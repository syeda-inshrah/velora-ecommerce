import { logActivity } from "./activity";
import { db, now, uniqueViolation } from "./db";
import { AppError } from "./errors";
import type { ProductInput } from "./schemas";
import { randomId } from "./tokens";
import { LOW_STOCK, type OrderStatus } from "./types";

const columns = (p: ProductInput) => ({
  slug: p.slug, name: p.name, description: p.description, category: p.category, price: p.price, stock: p.stock, active: p.active ? 1 : 0,
  tags: JSON.stringify(p.tags.filter(Boolean)), specs: JSON.stringify({ material: p.material, dimensions: p.dimensions, care: p.care }), image: p.imagePath, t: now(),
});

async function uniqueSlug(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (e) {
    if (uniqueViolation(e, "slug"))
      throw new AppError(409, "slug_taken", "Another product already uses that web address.", { slug: "Another product already uses that web address." });
    throw e;
  }
}

export async function createProduct(p: ProductInput, actor: string) {
  const id = randomId("prd");
  const c = columns(p);
  await uniqueSlug(() =>
    db.run(
      `INSERT INTO products (id, slug, name, description, category, price_cents, stock_quantity, active, tags, specs, image_path, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id, c.slug, c.name, c.description, c.category, c.price, c.stock, c.active, c.tags, c.specs, c.image, c.t, c.t,
    ),
  );
  await logActivity("product.created", id, actor, { name: p.name });
  return id;
}

/** `expectedStock` is the stock the form was opened with, so an edit never undoes an order placed meanwhile. */
export async function updateProduct(id: string, p: ProductInput, expectedStock: number, actor: string) {
  await db.tx(async () => {
    const cur = await db.get<{ stock_quantity: number; price_cents: number }>("SELECT stock_quantity, price_cents FROM products WHERE id = ? FOR UPDATE", id);
    if (!cur) throw new AppError(404, "not_found", "That product no longer exists.");
    if (cur.stock_quantity !== expectedStock)
      throw new AppError(409, "stale", `Stock changed to ${cur.stock_quantity} while you were editing. Reload the page, then save again.`, { stock: `Now ${cur.stock_quantity}.` });
    const c = columns(p);
    await uniqueSlug(() =>
      db.run(
        `UPDATE products SET slug=?, name=?, description=?, category=?, price_cents=?, stock_quantity=?,
         active=?, tags=?, specs=?, image_path=?, updated_at=? WHERE id=?`,
        c.slug, c.name, c.description, c.category, c.price, c.stock, c.active, c.tags, c.specs, c.image, c.t, id,
      ),
    );
    await logActivity("product.updated", id, actor, { name: p.name, stock_from: cur.stock_quantity, stock_to: p.stock, price_from: cur.price_cents, price_to: p.price });
  });
}

export async function setHandoffState(id: string, state: "new" | "resolved", actor: string) {
  const n = await db.run("UPDATE handoffs SET state = ?, resolved_at = ? WHERE id = ?", state, state === "resolved" ? now() : null, id);
  if (!n) throw new AppError(404, "not_found", "That request no longer exists.");
  await logActivity("handoff.state", id, actor, { state });
}

export async function dashboard() {
  const one = async (sql: string) => (await db.value<number>(sql))!;
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10));
  const [rows, totalCents, orders, sampleOrders, open, activeProducts, newHandoffs, byStatus, lowStock] = await Promise.all([
    db.all<{ day: string; cents: number; orders: number }>(
      "SELECT substr(created_at,1,10) AS day, SUM(subtotal_cents) AS cents, COUNT(*) AS orders FROM orders WHERE order_status <> 'cancelled' AND created_at >= ? GROUP BY day",
      days[0],
    ),
    one("SELECT COALESCE(SUM(subtotal_cents),0) FROM orders WHERE order_status <> 'cancelled'"),
    one("SELECT COUNT(*) FROM orders"),
    one("SELECT COUNT(*) FROM orders WHERE session_id = 'seed'"),
    one("SELECT COUNT(*) FROM orders WHERE order_status IN ('placed','processing')"),
    one("SELECT COUNT(*) FROM products WHERE active = 1"),
    one("SELECT COUNT(*) FROM handoffs WHERE state = 'new'"),
    db.all<{ status: OrderStatus; n: number }>("SELECT order_status AS status, COUNT(*) AS n FROM orders GROUP BY order_status"),
    db.all<{ id: string; name: string; stock: number }>("SELECT id, name, stock_quantity AS stock FROM products WHERE active = 1 AND stock_quantity <= ? ORDER BY stock_quantity, name", LOW_STOCK),
  ]);
  return {
    totalCents, orders, sampleOrders, open, activeProducts, newHandoffs,
    series: days.map((d) => rows.find((r) => r.day === d) ?? { day: d, cents: 0, orders: 0 }),
    byStatus, lowStock,
  };
}

export async function assistantStats() {
  const one = async (sql: string) => (await db.value<number>(sql))!;
  const [conversations, questions, intents, modes, handoffs] = await Promise.all([
    one("SELECT COUNT(*) FROM assistant_sessions"),
    one("SELECT COUNT(*) FROM assistant_messages WHERE role = 'user'"),
    db.all<{ intent: string; n: number }>("SELECT intent, COUNT(*) AS n FROM assistant_messages WHERE role = 'assistant' GROUP BY intent ORDER BY n DESC, intent"),
    db.all<{ mode: string; n: number }>("SELECT mode, COUNT(*) AS n FROM assistant_messages WHERE role = 'assistant' GROUP BY mode"),
    db.all<{ id: string; message: string; contact: string | null; state: "new" | "resolved"; createdAt: string }>(
      'SELECT id, message, contact, state, created_at AS "createdAt" FROM handoffs ORDER BY state, created_at DESC LIMIT 50',
    ),
  ]);
  return { conversations, questions, intents, modes, handoffs };
}

export function recentActivity(limit = 8) {
  return db.all<{ id: number; action: string; actor: string; metadata: string; createdAt: string }>(
    'SELECT id, action, actor, metadata, created_at AS "createdAt" FROM activity ORDER BY id DESC LIMIT ?',
    limit,
  );
}
