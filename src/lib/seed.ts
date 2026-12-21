import { db, type Row } from "./db";
import type { CategoryId, OrderStatus, Specs } from "./types";
import { randomReference, verificationHash } from "./tokens";

type Seed = { slug: string; name: string; category: CategoryId; price: number; stock: number; description: string; tags: string[]; specs: Specs };

/** Twelve fictional products. Nothing here is for sale. */
export const PRODUCTS: Seed[] = [
  {
    slug: "halden-linen-throw", name: "Halden Linen Throw", category: "home", price: 11800, stock: 9,
    description: "A generous washed-linen throw in undyed oat, with a short hand-knotted fringe along one end. Heavy enough to hold its folds on the arm of a sofa, and light enough for a summer bed.",
    tags: ["linen", "throw", "blanket", "textile", "bedroom", "sofa", "gift", "undyed"],
    specs: { material: "100% European flax linen, undyed", dimensions: "130 × 180 cm (51 × 71 in), 780 g", care: "Machine wash cool with like colours. Line dry. Softens with each wash." },
  },
  {
    slug: "orrin-ceramic-mug", name: "Orrin Ceramic Mug", category: "home", price: 2800, stock: 24,
    description: "A straight-sided stoneware mug in a warm speckled glaze. The round handle takes three fingers and the base sits flat on a saucer or a stack of papers.",
    tags: ["ceramic", "stoneware", "mug", "cup", "coffee", "tea", "kitchen", "morning", "gift"],
    specs: { material: "Stoneware with a food-safe speckled glaze", dimensions: "9 cm diameter × 9.2 cm tall, holds 350 ml", care: "Dishwasher and microwave safe." },
  },
  {
    slug: "sill-ceramic-vase", name: "Sill Ceramic Vase", category: "home", price: 6400, stock: 6,
    description: "A round-bellied vase with a narrow neck, finished in a dry matte olive glaze. One branch is enough to fill it.",
    tags: ["ceramic", "stoneware", "vase", "flowers", "branch", "decor", "matte", "olive"],
    specs: { material: "Stoneware, matte outside and glazed inside", dimensions: "16 cm diameter × 23 cm tall, 4 cm neck", care: "Holds water. Rinse by hand after use." },
  },
  {
    slug: "tarn-oak-desk-tray", name: "Tarn Oak Desk Tray", category: "desk", price: 5200, stock: 11,
    description: "A shallow tray cut from solid oak with rounded corners and one divider: pens on the long side, keys and clips on the short one.",
    tags: ["oak", "wood", "tray", "desk", "office", "organiser", "storage", "gift"],
    specs: { material: "Solid white oak, finished with hard-wax oil", dimensions: "34 × 17 × 3 cm", care: "Wipe with a dry cloth. Re-oil once a year." },
  },
  {
    slug: "pebble-notebook", name: "Pebble Notebook", category: "desk", price: 1800, stock: 40,
    description: "160 blank pages behind a speckled stone-grey cover. It opens flat, closes with an olive elastic and keeps your place with a ribbon.",
    tags: ["notebook", "paper", "journal", "writing", "stationery", "desk", "office", "gift"],
    specs: { material: "Recycled board cover, 100 gsm uncoated paper", dimensions: "14.5 × 20.5 cm, 160 blank pages", care: "Keep dry." },
  },
  {
    slug: "stave-brass-pen", name: "Stave Brass Pen", category: "desk", price: 4200, stock: 3,
    description: "A slim ballpoint turned from a single brass bar. It arrives bright and darkens where you hold it.",
    tags: ["brass", "metal", "pen", "writing", "stationery", "desk", "office", "gift"],
    specs: { material: "Solid brass, unlacquered", dimensions: "15 cm long × 1.3 cm diameter, 38 g", care: "Takes standard G2 refills. Polish with a soft cloth to restore the shine." },
  },
  {
    slug: "low-light-candle", name: "Low Light Candle", category: "wellness", price: 3400, stock: 18,
    description: "Soy wax poured into an olive stoneware pot, scented with cedar and dried fig. When the wax is gone, the pot holds pencils.",
    tags: ["candle", "soy", "scent", "cedar", "fig", "evening", "stoneware", "ceramic", "gift"],
    specs: { material: "Soy wax, cotton wick, stoneware pot", dimensions: "10 cm diameter × 9 cm tall, 280 g wax, about 45 hours", care: "Trim the wick to 5 mm. Never leave a lit candle unattended." },
  },
  {
    slug: "cinder-incense-dish", name: "Cinder Incense Dish", category: "wellness", price: 2600, stock: 0,
    description: "A wide, dark ceramic dish with a raised holder set off-centre, so the ash falls inside the rim.",
    tags: ["ceramic", "incense", "dish", "scent", "evening", "dark", "holder"],
    specs: { material: "Unglazed dark stoneware", dimensions: "20 cm diameter × 2.5 cm tall, fits 2 mm sticks", care: "Empty when cool. Wash by hand." },
  },
  {
    slug: "rest-linen-eye-pillow", name: "Rest Linen Eye Pillow", category: "wellness", price: 2400, stock: 15,
    description: "A softly weighted pillow in sage linen, filled with flax seed. Use it to block the light for a nap or a long flight.",
    tags: ["linen", "pillow", "eye", "flax", "nap", "rest", "textile", "flight", "gift"],
    specs: { material: "Linen cover, flax seed filling, unscented", dimensions: "24 × 10.5 cm, 220 g", care: "Spot clean only. Do not soak." },
  },
  {
    slug: "clearwater-glass-bottle", name: "Clearwater Glass Bottle", category: "travel", price: 3800, stock: 13,
    description: "A clear glass water bottle with a turned oak cap and a woven sleeve that keeps it from slipping or knocking.",
    tags: ["glass", "bottle", "water", "drink", "travel", "reusable", "oak", "gift"],
    specs: { material: "Borosilicate glass, oak cap, cotton sleeve", dimensions: "8 cm diameter × 25 cm tall, holds 750 ml", care: "Hand wash the glass. Keep the cap out of the dishwasher. Cold drinks only." },
  },
  {
    slug: "passage-travel-organizer", name: "Passage Travel Organizer", category: "travel", price: 5600, stock: 8,
    description: "A structured canvas case for cables, chargers and passports, closed by a brass zip and a leather band.",
    tags: ["organizer", "organiser", "pouch", "case", "canvas", "travel", "cables", "storage", "packing", "gift"],
    specs: { material: "Waxed cotton canvas, leather band, brass zip", dimensions: "29 × 18.5 × 5 cm, four inner pockets", care: "Brush off dry dirt. Wipe with a damp cloth." },
  },
  {
    slug: "waypoint-luggage-tag", name: "Waypoint Luggage Tag", category: "travel", price: 1500, stock: 32,
    description: "Two layers of tan leather stitched around a card for your details, with a strap that loops through any handle.",
    tags: ["leather", "tag", "luggage", "suitcase", "travel", "stitched", "packing", "gift"],
    specs: { material: "Vegetable-tanned leather, brass eyelet", dimensions: "11.5 × 19.5 cm", care: "Condition occasionally. Darkens with use." },
  },
];

/** Styling pairs used for "Goes with" and personal recommendations. */
export const PAIRS: Record<string, string[]> = {
  "halden-linen-throw": ["low-light-candle", "orrin-ceramic-mug", "rest-linen-eye-pillow"],
  "orrin-ceramic-mug": ["tarn-oak-desk-tray", "halden-linen-throw", "pebble-notebook"],
  "sill-ceramic-vase": ["low-light-candle", "orrin-ceramic-mug", "halden-linen-throw"],
  "tarn-oak-desk-tray": ["stave-brass-pen", "pebble-notebook", "orrin-ceramic-mug"],
  "pebble-notebook": ["stave-brass-pen", "tarn-oak-desk-tray", "orrin-ceramic-mug"],
  "stave-brass-pen": ["pebble-notebook", "tarn-oak-desk-tray", "passage-travel-organizer"],
  "low-light-candle": ["halden-linen-throw", "rest-linen-eye-pillow", "sill-ceramic-vase"],
  "cinder-incense-dish": ["low-light-candle", "sill-ceramic-vase", "rest-linen-eye-pillow"],
  "rest-linen-eye-pillow": ["low-light-candle", "halden-linen-throw", "passage-travel-organizer"],
  "clearwater-glass-bottle": ["passage-travel-organizer", "waypoint-luggage-tag", "rest-linen-eye-pillow"],
  "passage-travel-organizer": ["waypoint-luggage-tag", "clearwater-glass-bottle", "stave-brass-pen"],
  "waypoint-luggage-tag": ["passage-travel-organizer", "clearwater-glass-bottle", "pebble-notebook"],
};

/** Image files an admin may assign. There is deliberately no upload. */
export const APPROVED_IMAGES = PRODUCTS.map((p) => `/images/products/${p.slug}.webp`);
export const SEED_SESSION = "seed";

/** A connection that takes `$1`-style queries: the migration transaction, or the shared pool. */
export type SeedConn = { query(text: string, params: unknown[]): Promise<{ rows: Row[] }> };
const sharedConn: SeedConn = { query: async (t, p) => ({ rows: await db.all(t, ...p) }) };

/** Idempotent: adds missing products by slug and never overwrites one that exists, so admin edits survive. */
export async function seedProducts(c: SeedConn): Promise<number> {
  const t = new Date().toISOString();
  let added = 0;
  for (const [i, p] of PRODUCTS.entries()) {
    const r = await c.query(
      `INSERT INTO products (id, slug, name, description, category, price_cents, stock_quantity, tags, specs, image_path, sort_order, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) ON CONFLICT (slug) DO NOTHING RETURNING id`,
      [`prd_${p.slug}`, p.slug, p.name, p.description, p.category, p.price, p.stock, JSON.stringify(p.tags), JSON.stringify(p.specs), `/images/products/${p.slug}.webp`, i + 1, t, t],
    );
    added += r.rows.length;
  }
  return added;
}

/** Fictional orders so the dashboard has something to show. Marked "Sample" everywhere in the admin. */
export async function seedSampleOrders(c: SeedConn): Promise<number> {
  // Only into a store with no orders at all, so it can never mix with real demo activity.
  if ((await c.query("SELECT 1 FROM orders LIMIT 1", [])).rows.length) return 0;
  const people = ["Ines Sample", "Theo Sample", "Mara Sample", "Jonas Sample", "Priya Sample", "Owen Sample"];
  const plan: { daysAgo: number; status: OrderStatus; items: [number, number][] }[] = [
    { daysAgo: 13, status: "delivered", items: [[1, 2], [4, 1]] },
    { daysAgo: 11, status: "delivered", items: [[0, 1]] },
    { daysAgo: 10, status: "cancelled", items: [[11, 2]] },
    { daysAgo: 8, status: "delivered", items: [[3, 1], [5, 1]] },
    { daysAgo: 6, status: "delivered", items: [[6, 2]] },
    { daysAgo: 5, status: "shipped", items: [[10, 1], [11, 1]] },
    { daysAgo: 3, status: "shipped", items: [[2, 1], [6, 1]] },
    { daysAgo: 2, status: "processing", items: [[9, 1], [8, 1]] },
    { daysAgo: 1, status: "placed", items: [[4, 3]] },
  ];
  const steps: Record<OrderStatus, OrderStatus[]> = {
    placed: ["placed"], processing: ["placed", "processing"], shipped: ["placed", "processing", "shipped"],
    delivered: ["placed", "processing", "shipped", "delivered"], cancelled: ["placed", "cancelled"],
  };
  const known = new Set((await c.query("SELECT id FROM products", [])).rows.map((r) => r.id as string));
  let added = 0;
  for (const [i, o] of plan.entries()) {
    const at = Date.now() - o.daysAgo * 86_400_000;
    const id = `ord_seed_${i + 1}`;
    const ref = randomReference();
    const email = `sample${i + 1}@example.com`;
    const lines = o.items.map(([p, q]) => ({ p: PRODUCTS[p]!, q })).filter((l) => known.has(`prd_${l.p.slug}`));
    if (!lines.length) continue;
    const total = lines.reduce((s, l) => s + l.p.price * l.q, 0);
    const chain = steps[o.status];
    const stamp = (k: number) => new Date(Math.min(at + k * 20 * 3_600_000, Date.now() - 60_000)).toISOString();
    const r = await c.query(
      `INSERT INTO orders (id, public_reference, session_id, customer_name, customer_email, order_status, subtotal_cents, idempotency_key, verification_hash, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING RETURNING id`,
      [id, ref, SEED_SESSION, people[i % people.length], email, o.status, total, `seed-${i + 1}`, verificationHash(ref, email), stamp(0), stamp(chain.length - 1)],
    );
    if (!r.rows.length) continue;
    for (const l of lines) await c.query("INSERT INTO order_items VALUES ($1,$2,$3,$4,$5)", [id, `prd_${l.p.slug}`, l.p.name, l.p.price, l.q]);
    for (const [k, s] of chain.entries())
      await c.query("INSERT INTO order_events (order_id, from_status, to_status, actor, created_at) VALUES ($1,$2,$3,$4,$5)", [id, chain[k - 1] ?? null, s, "seed", stamp(k)]);
    added++;
  }
  return added;
}

/** Safe to run any number of times. */
export async function seedAll(c: SeedConn = sharedConn) {
  return { products: await seedProducts(c), sampleOrders: await seedSampleOrders(c) };
}

/** Clears shopper data and restores the seed. Admin accounts and sessions stay. */
export async function resetDemo() {
  await db.tx(async () => {
    for (const t of ["outbox", "order_events", "order_items", "orders", "cart_items", "carts", "product_views", "assistant_messages", "assistant_sessions", "handoffs", "activity", "products"])
      await db.run(`DELETE FROM ${t}`);
    await seedAll();
  });
}
