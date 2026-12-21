import { db } from "./db";
import { PAIRS } from "./seed";
import type { CategoryId, Product } from "./types";

type Row = {
  id: string; slug: string; name: string; description: string; category: CategoryId; price_cents: number;
  stock_quantity: number; active: number; tags: string; specs: string; image_path: string;
};

export function toProduct(r: Row): Product {
  return {
    id: r.id, slug: r.slug, name: r.name, description: r.description, category: r.category, priceCents: r.price_cents,
    stock: r.stock_quantity, active: r.active === 1, tags: JSON.parse(r.tags), specs: JSON.parse(r.specs), imagePath: r.image_path,
  };
}

export async function listProducts(includeInactive = false): Promise<Product[]> {
  const rows = await db.all<Row>(`SELECT * FROM products ${includeInactive ? "" : "WHERE active = 1"} ORDER BY sort_order, name`);
  return rows.map(toProduct);
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const r = await db.get<Row>("SELECT * FROM products WHERE slug = ? AND active = 1", slug);
  return r ? toProduct(r) : null;
}

export async function getProductById(id: string): Promise<Product | null> {
  const r = await db.get<Row>("SELECT * FROM products WHERE id = ?", id);
  return r ? toProduct(r) : null;
}

// ---------------------------------------------------------------- search
const SYNONYMS: Record<string, string> = {
  cup: "mug", blanket: "throw", plaid: "throw", diary: "notebook", journal: "notebook", pottery: "ceramic", wooden: "wood",
  candles: "candle", organiser: "organizer", organisers: "organizer", flask: "bottle", pencil: "pen", sleep: "nap", suitcase: "luggage",
  fabric: "textile", office: "desk", flower: "flowers", journey: "travel", trip: "travel", flight: "flight",
};
const STOP = new Set(
  "a an the for and or of to in on with my me i is are do does you your have some something any anything please show find want need looking look buy get can could would like that this it under over below less more than products product items item gift gifts present stuff things thing up at from about which what who she he they her his their him them mum mom dad friend good nice great best best us we".split(" "),
);

export function stem(w: string) {
  const s = SYNONYMS[w] ?? w;
  const t = s.length > 3 && s.endsWith("s") && !s.endsWith("ss") ? s.slice(0, -1) : s;
  return SYNONYMS[t] ?? t;
}

export function terms(query: string): string[] {
  return [...new Set((query.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !STOP.has(w)).map(stem))].slice(0, 8);
}

const words = (s: string) => new Set((s.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(stem));
const hit = (set: Set<string>, t: string) => set.has(t) || (t.length >= 3 && [...set].some((w) => w.startsWith(t)));

/** Relevance of one product for already-stemmed terms. Zero means no match. */
export function score(p: Product, ts: string[]): number {
  const name = words(p.name);
  const tags = words(`${p.tags.join(" ")} ${p.category}`);
  const body = words(`${p.description} ${p.specs.material}`);
  let total = 0;
  for (const t of ts) total += hit(name, t) ? 6 : hit(tags, t) ? 4 : hit(body, t) ? 1 : 0;
  return total;
}

export type SortKey = "featured" | "price-asc" | "price-desc" | "name";
export type Filters = { q?: string; category?: CategoryId; minCents?: number; maxCents?: number; inStock?: boolean; sort?: SortKey };

/** Storefront search: every word must match somewhere. */
export async function searchProducts(f: Filters, source?: Product[]): Promise<Product[]> {
  return searchIn(f, source ?? (await listProducts()));
}

/** The same search over products already loaded. */
export function searchIn(f: Filters, source: Product[]): Product[] {
  const raw = (f.q ?? "").trim();
  // A query made only of stop words ("gift") still has to mean something.
  const ts = raw ? (terms(raw).length ? terms(raw) : (raw.toLowerCase().match(/[a-z0-9]+/g) ?? []).map(stem)) : [];
  if (raw && !ts.length) return [];
  const found = source
    .filter((p) => !f.category || p.category === f.category)
    .filter((p) => f.minCents === undefined || p.priceCents >= f.minCents)
    .filter((p) => f.maxCents === undefined || p.priceCents <= f.maxCents)
    .filter((p) => !f.inStock || p.stock > 0)
    .map((p) => ({ p, s: ts.length ? score(p, ts) : 1 }))
    .filter(({ p, s }) => s > 0 && ts.every((t) => score(p, [t]) > 0));
  const sort = f.sort ?? "featured";
  if (sort === "price-asc") found.sort((a, b) => a.p.priceCents - b.p.priceCents);
  else if (sort === "price-desc") found.sort((a, b) => b.p.priceCents - a.p.priceCents);
  else if (sort === "name") found.sort((a, b) => a.p.name.localeCompare(b.p.name));
  else if (ts.length) found.sort((a, b) => b.s - a.s);
  return found.map(({ p }) => p);
}

// ---------------------------------------------------------------- personal recommendations
export async function recordView(sessionId: string, productId: string) {
  if (!(await db.get("SELECT 1 FROM products WHERE id = ? AND active = 1", productId))) return;
  await db.run("INSERT INTO product_views VALUES (?,?,?) ON CONFLICT (session_id, product_id) DO UPDATE SET viewed_at = excluded.viewed_at", sessionId, productId, new Date().toISOString());
}

export type Recommendation = { product: Product; reason: string | null };

/**
 * Scores in-stock products against this session's cart, demo orders and viewed products.
 * Each reason names the signal that actually earned the recommendation.
 */
export async function recommend(
  sessionId: string | null,
  opts: { limit?: number; maxCents?: number; minCents?: number; category?: CategoryId; terms?: string[]; exclude?: string[]; giftOnly?: boolean } = {},
): Promise<Recommendation[]> {
  const all = await listProducts();
  const byId = new Map(all.map((p) => [p.id, p]));
  const bySlug = new Map(all.map((p) => [p.slug, p]));
  const get = async (sql: string) => (sessionId ? await db.column<string>(sql, sessionId) : []);
  const [cart, bought, viewed] = await Promise.all([
    get("SELECT i.product_id FROM cart_items i JOIN carts c ON c.id = i.cart_id WHERE c.session_id = ? ORDER BY i.added_at DESC"),
    get("SELECT DISTINCT i.product_id FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.session_id = ? AND o.order_status <> 'cancelled'"),
    get("SELECT product_id FROM product_views WHERE session_id = ? ORDER BY viewed_at DESC LIMIT 6"),
  ]);

  const scored = new Map<string, { s: number; top: number; reason: string | null }>();
  const add = (id: string, s: number, reason: string | null) => {
    const cur = scored.get(id) ?? { s: 0, top: 0, reason: null };
    cur.s += s;
    if (reason && s > cur.top) { cur.top = s; cur.reason = reason; }
    scored.set(id, cur);
  };
  const signal = (ids: string[], weight: number, phrase: (n: string) => string) => {
    ids.forEach((id, i) => {
      const p = byId.get(id);
      if (!p) return;
      const w = weight / (1 + i * 0.35);
      (PAIRS[p.slug] ?? []).forEach((slug, k) => { const q = bySlug.get(slug); if (q) add(q.id, w * (1 - k * 0.2), phrase(p.name)); });
      for (const q of all) if (q.id !== id && q.category === p.category) add(q.id, w * 0.25, phrase(p.name));
    });
  };
  signal(cart, 6, (n) => `Goes with the ${n} in your cart`);
  signal(bought, 4, (n) => `Goes with the ${n} you ordered`);
  signal(viewed, 3, (n) => `Because you looked at the ${n}`);
  viewed.forEach((id, i) => add(id, 2 / (1 + i * 0.35), "You looked at this earlier"));

  const skip = new Set([...cart, ...bought, ...(opts.exclude ?? [])]);
  return all
    .filter((p) => p.stock > 0 && !skip.has(p.id))
    .filter((p) => (opts.maxCents === undefined || p.priceCents <= opts.maxCents) && (opts.minCents === undefined || p.priceCents >= opts.minCents))
    .filter((p) => !opts.category || p.category === opts.category)
    .filter((p) => !opts.giftOnly || p.tags.includes("gift"))
    .filter((p) => !opts.terms?.length || score(p, opts.terms) > 0)
    .map((p, i) => ({ p, i, m: scored.get(p.id), t: opts.terms?.length ? score(p, opts.terms) : 0 }))
    .sort((a, b) => b.t * 2 + (b.m?.s ?? 0) - (a.t * 2 + (a.m?.s ?? 0)) || a.i - b.i)
    .slice(0, opts.limit ?? 3)
    .map(({ p, m }) => ({ product: p, reason: m?.reason ?? null }));
}

export async function goesWith(p: Product): Promise<Product[]> {
  const all = await listProducts();
  const picks = (PAIRS[p.slug] ?? []).map((s) => all.find((q) => q.slug === s)).filter((q): q is Product => !!q);
  for (const q of all) if (picks.length < 3 && q.id !== p.id && q.category === p.category && !picks.includes(q)) picks.push(q);
  return picks.slice(0, 3);
}
