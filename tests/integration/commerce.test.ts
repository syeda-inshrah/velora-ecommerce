import { execFile } from "node:child_process";
import type { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { promisify } from "node:util";
import { beforeEach, describe, expect, it } from "vitest";
import { addToCart, getCart, removeFromCart, setQuantity } from "@/lib/cart";
import { recommend, recordView } from "@/lib/catalog";
import { closeDb, db, driver } from "@/lib/db";
import { adminOrders, changeStatus, lookupOrder, orderForSession, placeOrder } from "@/lib/orders";
import { deliver, listOutbox } from "@/lib/outbox";
import { resetDemo } from "@/lib/seed";
import { updateProduct } from "@/lib/admin";
import { createAdmin, adminForToken, login } from "@/lib/auth";

const MUG = "prd_orrin-ceramic-mug";
const PEN = "prd_stave-brass-pen";
const DISH = "prd_cinder-incense-dish";
const stock = (id: string) => db.value<number>("SELECT stock_quantity FROM products WHERE id = ?", id);
const key = (n: number | string) => `test-key-${n}-`.padEnd(24, "x");
const buy = async (s: string, k: string, email = "sam@example.com") => await placeOrder(s, { name: "Sam Sample", email, idempotencyKey: k, expectedSubtotalCents: (await getCart(s)).subtotalCents });

beforeEach(() => resetDemo());

describe("cart", () => {
  it("adds, updates and removes with server totals, and survives a restart", async () => {
    await addToCart("s", MUG, 2);
    expect(await addToCart("s", PEN, 1)).toMatchObject({ count: 3, subtotalCents: 2 * 2800 + 4200 });
    await closeDb();
    expect((await getCart("s")).count).toBe(3);
    expect((await setQuantity("s", MUG, 1)).subtotalCents).toBe(7000);
    expect((await removeFromCart("s", PEN)).subtotalCents).toBe(2800);
    expect((await getCart("other")).count).toBe(0);
  });
  it("refuses sold out, too many, invalid and unknown", async () => {
    await expect(addToCart("s", DISH, 1)).rejects.toThrow(/sold out/);
    await expect(addToCart("s", PEN, 4)).rejects.toThrow(/Only 3/);
    await addToCart("s", PEN, 3);
    await expect(addToCart("s", PEN, 1)).rejects.toThrow(/Only 3/);
    for (const q of [0, -1, 1.5, 11, NaN]) await expect(addToCart("s", MUG, q)).rejects.toThrow();
    await expect(addToCart("s", "nope", 1)).rejects.toThrow(/no longer/);
  });
});

describe("checkout", () => {
  it("stores the order, takes stock once and replays without a second order", async () => {
    await addToCart("s", MUG, 2);
    const total = (await getCart("s")).subtotalCents;
    const a = await buy("s", key(1));
    expect(await stock(MUG)).toBe(22);
    expect((await getCart("s")).count).toBe(0);
    const b = await placeOrder("s", { name: "Sam Sample", email: "sam@example.com", idempotencyKey: key(1), expectedSubtotalCents: total });
    expect(b).toMatchObject({ reference: a.reference, replayed: true });
    expect(await stock(MUG)).toBe(22);
    expect((await adminOrders()).filter((o) => !o.sample)).toHaveLength(1);
    await addToCart("thief", MUG, 1);
    await expect(buy("thief", key(1))).rejects.toThrow();
  });
  it("rejects stale totals, empty carts and stock that ran out, changing nothing", async () => {
    await expect(buy("s", key(1))).rejects.toThrow(/empty/);
    await addToCart("s", PEN, 3);
    await expect(placeOrder("s", { name: "Sam", email: "a@example.com", idempotencyKey: key(2), expectedSubtotalCents: 1 })).rejects.toThrow(/price/);
    await addToCart("s", MUG, 1);
    await addToCart("t", PEN, 1);
    await buy("t", key(3));
    await expect(buy("s", key(4))).rejects.toThrow(/Only 2 left/);
    expect(await stock(MUG)).toBe(24);
    expect((await getCart("s")).count).toBe(4);
  });
  it("keeps snapshots when the product changes, and the database refuses edits", async () => {
    await addToCart("s", MUG, 1);
    const { reference } = await buy("s", key(1));
    await db.run("UPDATE products SET price_cents = 9900, name = 'Other' WHERE id = ?", MUG);
    expect((await lookupOrder(reference, "sam@example.com")).items).toEqual([{ name: "Orrin Ceramic Mug", quantity: 1, priceCents: 2800 }]);
    await expect(db.run("UPDATE order_items SET quantity = 5")).rejects.toThrow(/immutable/);
    await expect(db.run("UPDATE products SET stock_quantity = -1 WHERE id = ?", MUG)).rejects.toThrow(/check constraint/);
  });
  it("is off unless demo mode is on", async () => {
    await addToCart("s", MUG, 1);
    process.env.DEMO_MODE = "false";
    try { await expect(buy("s", key(1))).rejects.toThrow(/turned off/); } finally { process.env.DEMO_MODE = "true"; }
  });
  it("lets separate processes compete for the last items without overselling", async () => {
    const sessions = Array.from({ length: 6 }, (_, i) => `race-${i}`);
    for (const s of sessions) await addToCart(s, PEN, 1);
    // Six processes, each with its own Postgres connection through the production pg driver.
    const server = new PGLiteSocketServer({ db: (await driver()).raw as PGlite, host: "127.0.0.1", port: 0, maxConnections: 12 });
    await server.start();
    const port = server.getServerConn().split(":").pop();
    const env = { ...process.env, DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${port}/postgres?sslmode=disable`, DATABASE_POOL_MAX: "1" };
    const run = promisify(execFile);
    const out = await Promise.all(sessions.map((s, i) => run(process.execPath, ["--import", "tsx", "tests/integration/buy-worker.ts", s, key(i)], { env }))).finally(() => server.stop());
    const results = out.map((o) => o.stdout.trim());
    expect(results.filter((r) => r === "ok")).toHaveLength(3);
    expect(results.filter((r) => r.startsWith("stock_changed"))).toHaveLength(3);
    expect(await stock(PEN)).toBe(0);
  }, 60_000);
});

describe("order lookup", () => {
  it("needs the matching pair and never says which part was wrong", async () => {
    await addToCart("s", MUG, 1);
    const { reference } = await buy("s", key(1), "Sam@Example.com");
    const v = await lookupOrder(` ${reference.toLowerCase()} `, "sam@EXAMPLE.com");
    expect(v).toMatchObject({ reference, status: "placed", subtotalCents: 2800 });
    expect(JSON.stringify(v)).not.toMatch(/example\.com|Sample|ord_/i);
    const fail = async (r: string, e: string) => { try { await lookupOrder(r, e); return "found"; } catch (x) { return (x as Error).message; } };
    expect(await fail(reference, "eve@example.com")).toBe(await fail("VL-22222-22222", "sam@example.com"));
    expect(await fail("' OR 1=1 --", "sam@example.com")).toMatch(/No demo order/);
    expect(await orderForSession("s", reference)).not.toBeNull();
    expect(await orderForSession("eve", reference)).toBeNull();
  });
});

describe("admin order status", () => {
  it("follows the rules, restocks a cancelled order once and is visible to the shopper", async () => {
    await addToCart("s", MUG, 2);
    const { reference } = await buy("s", key(1));
    const id = (await adminOrders()).find((o) => o.reference === reference)!.id;
    await expect(changeStatus(id, "delivered", "placed", "t")).rejects.toThrow(/cannot become/);
    await changeStatus(id, "processing", "placed", "t");
    expect((await lookupOrder(reference, "sam@example.com")).status).toBe("processing");
    await expect(changeStatus(id, "cancelled", "placed", "t")).rejects.toThrow(/already/);
    await changeStatus(id, "cancelled", "processing", "t");
    expect(await stock(MUG)).toBe(24);
    await expect(changeStatus(id, "cancelled", "cancelled", "t")).rejects.toThrow();
    expect(await stock(MUG)).toBe(24);
  });
  it("does not restock a seeded sample order", async () => {
    const o = (await adminOrders("placed"))[0]!;
    const before = await stock("prd_pebble-notebook");
    await changeStatus(o.id, "cancelled", "placed", "t");
    expect(await stock("prd_pebble-notebook")).toBe(before);
  });
  it("refuses a product edit made from outdated stock", async () => {
    const p = { name: "Orrin Ceramic Mug", slug: "orrin-ceramic-mug", description: "x".repeat(30), category: "home" as const, price: 2800, stock: 30, active: true, tags: [], material: "Clay", dimensions: "9 cm", care: "Wash", imagePath: "/images/products/orrin-ceramic-mug.webp" };
    await expect(updateProduct(MUG, p, 20, "t")).rejects.toThrow(/Stock changed to 24/);
    await updateProduct(MUG, p, 24, "t");
    expect(await stock(MUG)).toBe(30);
  });
});

describe("messages", () => {
  it("saves one simulated receipt and calls no network", async () => {
    await addToCart("s", MUG, 1);
    const r = await buy("s", key(1));
    expect(r.messageIds).toEqual([]);
    const box = await listOutbox();
    expect(box).toHaveLength(1);
    expect(box[0]).toMatchObject({ status: "simulated", subject: "Your demo order is placed", recipient: "sam@example.com" });
    expect(box[0]!.body).toContain(r.reference);
  });
  it("over SMTP uses only the test inbox and records a failure as failed", async () => {
    Object.assign(process.env, { EMAIL_TRANSPORT: "smtp", SMTP_HOST: "127.0.0.1", SMTP_PORT: "1", SMTP_FROM: "a@example.com", DEMO_TEST_RECIPIENT: "owner@example.com" });
    try {
      await addToCart("s", MUG, 1);
      const r = await buy("s", key(1));
      expect((await listOutbox())[0]).toMatchObject({ status: "queued", recipient: "owner@example.com" });
      await deliver(r.messageIds);
      expect((await listOutbox())[0]!.status).toBe("failed");
    } finally {
      Object.assign(process.env, { EMAIL_TRANSPORT: "outbox", SMTP_HOST: "", DEMO_TEST_RECIPIENT: "" });
    }
  });
});

describe("recommendations", () => {
  it("change with the shopper and explain why", async () => {
    expect((await recommend(null)).every((r) => r.reason === null)).toBe(true);
    await recordView("s", PEN);
    const seen = await recommend("s");
    expect(seen.some((r) => r.reason === "Because you looked at the Stave Brass Pen")).toBe(true);
    await addToCart("s", "prd_clearwater-glass-bottle", 1);
    const withCart = await recommend("s");
    expect(withCart[0]).toMatchObject({ product: { slug: "passage-travel-organizer" }, reason: "Goes with the Clearwater Glass Bottle in your cart" });
    expect(withCart.every((r) => r.product.stock > 0 && r.product.slug !== "clearwater-glass-bottle")).toBe(true);
  });
});

describe("admin login", () => {
  it("accepts the right password only, and blocks repeated guesses", async () => {
    await createAdmin("admin@velora.example", "correct-horse-battery");
    const s = await login("ADMIN@velora.example", "correct-horse-battery", "ip");
    expect((await adminForToken(s.token))?.email).toBe("admin@velora.example");
    expect(await adminForToken("x".repeat(43))).toBeNull();
    expect(await db.value("SELECT password_hash FROM users")).not.toContain("correct");
    for (let i = 0; i < 8; i++) await expect(login("admin@velora.example", "wrong", `ip${i}`)).rejects.toThrow(/do not match/);
    await expect(login("admin@velora.example", "correct-horse-battery", "ipx")).rejects.toThrow(/Too many/);
  }, 30_000);
});
