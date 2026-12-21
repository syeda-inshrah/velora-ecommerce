import { beforeAll, describe, expect, it } from "vitest";
import { redact } from "@/lib/assistant/redact";
import { verifyClaims } from "@/lib/assistant/groq";
import { parseBudget } from "@/lib/assistant/rules";
import { listProducts, searchIn } from "@/lib/catalog";
import type { Product } from "@/lib/types";
import { formatCents, parseDollars } from "@/lib/money";
import { checkoutSchema, productSchema } from "@/lib/schemas";
import { TRANSITIONS } from "@/lib/types";


// Search runs over products loaded once from the seeded database.
let all: Product[] = [];
beforeAll(async () => { all = await listProducts(); });

describe("money", () => {
  it("parses dollars to exact cents", () => {
    expect(parseDollars("64")).toBe(6400);
    expect(parseDollars("$19.9")).toBe(1990);
    expect(parseDollars("0.29")).toBe(29);
    for (const bad of ["", "-4", "1.234", "1e3", "abc", "1,000"]) expect(parseDollars(bad)).toBeNull();
  });
  it("formats cents", () => {
    expect([formatCents(11800), formatCents(1999), formatCents(123405)]).toEqual(["$118", "$19.99", "$1,234.05"]);
  });
});

describe("search", () => {
  const slugs = (f: Parameters<typeof searchIn>[0]) => searchIn(f, all).map((p) => p.slug);
  it("finds ceramic in any case, name matches first", () => {
    const r = slugs({ q: "CeRaMiC" });
    expect(r).toEqual(slugs({ q: "ceramic" }));
    expect(new Set(r)).toEqual(new Set(["orrin-ceramic-mug", "sill-ceramic-vase", "low-light-candle", "cinder-incense-dish"]));
    expect(r.slice(0, 2)).toEqual(["orrin-ceramic-mug", "sill-ceramic-vase"]);
  });
  it("combines filters and sorts", () => {
    expect(slugs({ q: "ceramic", inStock: true })).not.toContain("cinder-incense-dish");
    expect(slugs({ category: "travel", maxCents: 4000, sort: "price-asc" })).toEqual(["waypoint-luggage-tag", "clearwater-glass-bottle"]);
    expect(slugs({})).toHaveLength(12);
  });
  it("understands synonyms and plurals and returns nothing for nonsense", () => {
    expect(slugs({ q: "cups" })[0]).toBe("orrin-ceramic-mug");
    expect(slugs({ q: "blanket" })[0]).toBe("halden-linen-throw");
    expect(slugs({ q: "gift" }).length).toBeGreaterThan(5);
    expect(slugs({ q: "spaceship" })).toEqual([]);
    expect(slugs({ q: "%_'\"" })).toEqual([]);
  });
});

describe("assistant parsing and safety", () => {
  it("reads budgets", () => {
    expect(parseBudget("a gift under $60")).toEqual({ max: 6000 });
    expect(parseBudget("between 20 and 40.50 dollars")).toEqual({ min: 2000, max: 4050 });
    expect(parseBudget("over $50")).toEqual({ min: 5000 });
    expect(parseBudget("a mug")).toEqual({});
  });
  it("redacts personal data", () => {
    const r = redact("I am sam@example.com, +1 (555) 010-2233, order VL-ABCDE-23456");
    expect(r).toBe("I am [email], [number], order [order reference]");
  });
  it("rejects invented prices and discounts from a model", () => {
    const mug = all.find((p) => p.slug === "orrin-ceramic-mug")!;
    expect(() => verifyClaims("The Orrin mug is $28.", [mug], false)).not.toThrow();
    expect(() => verifyClaims("The Orrin mug is $19.", [mug], false)).toThrow();
    expect(() => verifyClaims("Use the 20% off promo code today", [mug], true)).toThrow();
    expect(() => verifyClaims("It is in stock.", [], false)).toThrow();
  });
});

describe("validation", () => {
  const product = { name: "Test Bowl", slug: "test-bowl", description: "A small bowl used only for testing.", category: "home", price: "12.50", stock: 4, active: true, tags: ["bowl"], material: "Clay", dimensions: "10 cm", care: "Wipe clean", imagePath: "/images/products/orrin-ceramic-mug.webp" };
  it("accepts a valid product in cents", () => expect(productSchema.parse(product).price).toBe(1250));
  it.each([{ price: "-1" }, { price: "0.50" }, { stock: -1 }, { stock: 1.5 }, { category: "toys" }, { slug: "Bad Slug" }, { imagePath: "https://evil.test/x.png" }, { name: "<b>x</b>" }])("rejects %o", (bad) =>
    expect(productSchema.safeParse({ ...product, ...bad }).success).toBe(false));
  it("rejects bad checkout input", () => {
    const ok = { name: "Sam Sample", email: "sam@example.com", idempotencyKey: "k".repeat(20), expectedSubtotalCents: 100 };
    expect(checkoutSchema.safeParse(ok).success).toBe(true);
    for (const bad of [{ email: "nope" }, { name: "" }, { idempotencyKey: "x" }]) expect(checkoutSchema.safeParse({ ...ok, ...bad }).success).toBe(false);
  });
  it("only allows the documented status changes", () => {
    expect(TRANSITIONS).toEqual({ placed: ["processing", "cancelled"], processing: ["shipped", "cancelled"], shipped: ["delivered"], delivered: [], cancelled: [] });
  });
});
