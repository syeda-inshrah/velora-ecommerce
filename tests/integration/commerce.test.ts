import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { beforeEach, describe, expect, it } from "vitest";
import { addToCart, getCart, removeFromCart, setQuantity } from "@/lib/cart";
import { recommend, recordView } from "@/lib/catalog";
import { closeDb, getDb } from "@/lib/db";
import { adminOrders, changeStatus, lookupOrder, orderForSession, placeOrder } from "@/lib/orders";
import { deliver, listOutbox } from "@/lib/outbox";
import { resetDemo } from "@/lib/seed";
import { updateProduct } from "@/lib/admin";
import { createAdmin, adminForToken, login } from "@/lib/auth";

const MUG = "prd_orrin-ceramic-mug";
const PEN = "prd_stave-brass-pen";
const DISH = "prd_cinder-incense-dish";
const stock = (id: string) => getDb().prepare("SELECT stock_quantity FROM products WHERE id = ?").pluck().get(id);
const key = (n: number | string) => `test-key-${n}-`.padEnd(24, "x");
const buy = (s: string, k: string, email = "sam@example.com") => placeOrder(s, { name: "Sam Sample", email, idempotencyKey: k, expectedSubtotalCents: getCart(s).subtotalCents });

beforeEach(() => resetDemo(getDb()));

describe("cart", () => {
  it("adds, updates and removes with server totals, and survives a restart", () => {
    addToCart("s", MUG, 2);
    expect(addToCart("s", PEN, 1)).toMatchObject({ count: 3, subtotalCents: 2 * 2800 + 4200 });
    closeDb();
    expect(getCart("s").count).toBe(3);
    expect(setQuantity("s", MUG, 1).subtotalCents).toBe(7000);
    expect(removeFromCart("s", PEN).subtotalCents).toBe(2800);
    expect(getCart("other").count).toBe(0);
  });
  it("refuses sold out, too many, invalid and unknown", () => {
    expect(() => addToCart("s", DISH, 1)).toThrow(/sold out/);
    expect(() => addToCart("s", PEN, 4)).toThrow(/Only 3/);
    addToCart("s", PEN, 3);
    expect(() => addToCart("s", PEN, 1)).toThrow(/Only 3/);
    for (const q of [0, -1, 1.5, 11, NaN]) expect(() => addToCart("s", MUG, q)).toThrow();
    expect(() => addToCart("s", "nope", 1)).toThrow(/no longer/);
  });
});

describe("checkout", () => {
  it("stores the order, takes stock once and replays without a second order", () => {
    addToCart("s", MUG, 2);
    const total = getCart("s").subtotalCents;
    const a = buy("s", key(1));
    expect(stock(MUG)).toBe(22);
    expect(getCart("s").count).toBe(0);
    const b = placeOrder("s", { name: "Sam Sample", email: "sam@example.com", idempotencyKey: key(1), expectedSubtotalCents: total });
    expect(b).toMatchObject({ reference: a.reference, replayed: true });
    expect(stock(MUG)).toBe(22);
    expect(adminOrders().filter((o) => !o.sample)).toHaveLength(1);
    addToCart("thief", MUG, 1);
    expect(() => buy("thief", key(1))).toThrow();
  });
  it("rejects stale totals, empty carts and stock that ran out, changing nothing", () => {
    expect(() => buy("s", key(1))).toThrow(/empty/);
    addToCart("s", PEN, 3);
    expect(() => placeOrder("s", { name: "Sam", email: "a@example.com", idempotencyKey: key(2), expectedSubtotalCents: 1 })).toThrow(/price/);
    addToCart("s", MUG, 1);
    addToCart("t", PEN, 1);
    buy("t", key(3));
    expect(() => buy("s", key(4))).toThrow(/Only 2 left/);
    expect(stock(MUG)).toBe(24);
    expect(getCart("s").count).toBe(4);
  });
  it("keeps snapshots when the product changes, and the database refuses edits", () => {
    addToCart("s", MUG, 1);
    const { reference } = buy("s", key(1));
    getDb().prepare("UPDATE products SET price_cents = 9900, name = 'Other' WHERE id = ?").run(MUG);
    expect(lookupOrder(reference, "sam@example.com").items).toEqual([{ name: "Orrin Ceramic Mug", quantity: 1, priceCents: 2800 }]);
    expect(() => getDb().prepare("UPDATE order_items SET quantity = 5").run()).toThrow(/immutable/);
    expect(() => getDb().prepare("UPDATE products SET stock_quantity = -1 WHERE id = ?").run(MUG)).toThrow(/CHECK/);
  });
  it("is off unless demo mode is on", () => {
    addToCart("s", MUG, 1);
    process.env.DEMO_MODE = "false";
    try { expect(() => buy("s", key(1))).toThrow(/turned off/); } finally { process.env.DEMO_MODE = "true"; }
  });
  it("lets separate processes compete for the last items without overselling", async () => {
    const sessions = Array.from({ length: 6 }, (_, i) => `race-${i}`);
    for (const s of sessions) addToCart(s, PEN, 1);
    const run = promisify(execFile);
    const out = await Promise.all(sessions.map((s, i) => run(process.execPath, ["--import", "tsx", "tests/integration/buy-worker.ts", s, key(i)], { env: process.env })));
    const results = out.map((o) => o.stdout.trim());
    expect(results.filter((r) => r === "ok")).toHaveLength(3);
    expect(results.filter((r) => r.startsWith("stock_changed"))).toHaveLength(3);
    expect(stock(PEN)).toBe(0);
  }, 60_000);
});

describe("order lookup", () => {
  it("needs the matching pair and never says which part was wrong", () => {
    addToCart("s", MUG, 1);
    const { reference } = buy("s", key(1), "Sam@Example.com");
    const v = lookupOrder(` ${reference.toLowerCase()} `, "sam@EXAMPLE.com");
    expect(v).toMatchObject({ reference, status: "placed", subtotalCents: 2800 });
    expect(JSON.stringify(v)).not.toMatch(/example\.com|Sample|ord_/i);
    const fail = (r: string, e: string) => { try { lookupOrder(r, e); return "found"; } catch (x) { return (x as Error).message; } };
    expect(fail(reference, "eve@example.com")).toBe(fail("VL-22222-22222", "sam@example.com"));
    expect(fail("' OR 1=1 --", "sam@example.com")).toMatch(/No demo order/);
    expect(orderForSession("s", reference)).not.toBeNull();
    expect(orderForSession("eve", reference)).toBeNull();
  });
});

describe("admin order status", () => {
  it("follows the rules, restocks a cancelled order once and is visible to the shopper", () => {
    addToCart("s", MUG, 2);
    const { reference } = buy("s", key(1));
    const id = adminOrders().find((o) => o.reference === reference)!.id;
    expect(() => changeStatus(id, "delivered", "placed", "t")).toThrow(/cannot become/);
    changeStatus(id, "processing", "placed", "t");
    expect(lookupOrder(reference, "sam@example.com").status).toBe("processing");
    expect(() => changeStatus(id, "cancelled", "placed", "t")).toThrow(/already/);
    changeStatus(id, "cancelled", "processing", "t");
    expect(stock(MUG)).toBe(24);
    expect(() => changeStatus(id, "cancelled", "cancelled", "t")).toThrow();
    expect(stock(MUG)).toBe(24);
  });
  it("does not restock a seeded sample order", () => {
    const o = adminOrders("placed")[0]!;
    const before = stock("prd_pebble-notebook");
    changeStatus(o.id, "cancelled", "placed", "t");
    expect(stock("prd_pebble-notebook")).toBe(before);
  });
  it("refuses a product edit made from outdated stock", () => {
    const p = { name: "Orrin Ceramic Mug", slug: "orrin-ceramic-mug", description: "x".repeat(30), category: "home" as const, price: 2800, stock: 30, active: true, tags: [], material: "Clay", dimensions: "9 cm", care: "Wash", imagePath: "/images/products/orrin-ceramic-mug.webp" };
    expect(() => updateProduct(MUG, p, 20, "t")).toThrow(/Stock changed to 24/);
    updateProduct(MUG, p, 24, "t");
    expect(stock(MUG)).toBe(30);
  });
});

describe("messages", () => {
  it("saves one simulated receipt and calls no network", async () => {
    addToCart("s", MUG, 1);
    const r = buy("s", key(1));
    expect(r.messageIds).toEqual([]);
    const box = listOutbox();
    expect(box).toHaveLength(1);
    expect(box[0]).toMatchObject({ status: "simulated", subject: "Your demo order is placed", recipient: "sam@example.com" });
    expect(box[0]!.body).toContain(r.reference);
  });
  it("over SMTP uses only the test inbox and records a failure as failed", async () => {
    Object.assign(process.env, { EMAIL_TRANSPORT: "smtp", SMTP_HOST: "127.0.0.1", SMTP_PORT: "1", SMTP_FROM: "a@example.com", DEMO_TEST_RECIPIENT: "owner@example.com" });
    try {
      addToCart("s", MUG, 1);
      const r = buy("s", key(1));
      expect(listOutbox()[0]).toMatchObject({ status: "queued", recipient: "owner@example.com" });
      await deliver(r.messageIds);
      expect(listOutbox()[0]!.status).toBe("failed");
    } finally {
      Object.assign(process.env, { EMAIL_TRANSPORT: "outbox", SMTP_HOST: "", DEMO_TEST_RECIPIENT: "" });
    }
  });
});

describe("recommendations", () => {
  it("change with the shopper and explain why", () => {
    expect(recommend(null).every((r) => r.reason === null)).toBe(true);
    recordView("s", PEN);
    const seen = recommend("s");
    expect(seen.some((r) => r.reason === "Because you looked at the Stave Brass Pen")).toBe(true);
    addToCart("s", "prd_clearwater-glass-bottle", 1);
    const withCart = recommend("s");
    expect(withCart[0]).toMatchObject({ product: { slug: "passage-travel-organizer" }, reason: "Goes with the Clearwater Glass Bottle in your cart" });
    expect(withCart.every((r) => r.product.stock > 0 && r.product.slug !== "clearwater-glass-bottle")).toBe(true);
  });
});

describe("admin login", () => {
  it("accepts the right password only, and blocks repeated guesses", async () => {
    createAdmin("admin@velora.example", "correct-horse-battery");
    const s = await login("ADMIN@velora.example", "correct-horse-battery", "ip");
    expect(adminForToken(s.token)?.email).toBe("admin@velora.example");
    expect(adminForToken("x".repeat(43))).toBeNull();
    expect(getDb().prepare("SELECT password_hash FROM users").pluck().get()).not.toContain("correct");
    for (let i = 0; i < 8; i++) await expect(login("admin@velora.example", "wrong", `ip${i}`)).rejects.toThrow(/do not match/);
    await expect(login("admin@velora.example", "correct-horse-battery", "ipx")).rejects.toThrow(/Too many/);
  }, 30_000);
});
