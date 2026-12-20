import { logActivity } from "./activity";
import { getDb, now } from "./db";
import { AppError } from "./errors";
import type { ProductInput } from "./schemas";
import { randomId } from "./tokens";
import { LOW_STOCK, type OrderStatus } from "./types";

const columns = (p: ProductInput) => ({
  slug: p.slug, name: p.name, description: p.description, category: p.category, price: p.price, stock: p.stock, active: p.active ? 1 : 0,
  tags: JSON.stringify(p.tags.filter(Boolean)), specs: JSON.stringify({ material: p.material, dimensions: p.dimensions, care: p.care }), image: p.imagePath, t: now(),
});

function uniqueSlug(run: () => void) {
  try {
    run();
  } catch (e) {
    if (e instanceof Error && e.message.includes("UNIQUE constraint failed: products.slug"))
      throw new AppError(409, "slug_taken", "Another product already uses that web address.", { slug: "Another product already uses that web address." });
    throw e;
  }
}

export function createProduct(p: ProductInput, actor: string) {
  const id = randomId("prd");
  uniqueSlug(() =>
    getDb()
      .prepare(
        `INSERT INTO products (id, slug, name, description, category, price_cents, stock_quantity, active, tags, specs, image_path, created_at, updated_at)
         VALUES (@id,@slug,@name,@description,@category,@price,@stock,@active,@tags,@specs,@image,@t,@t)`,
      )
      .run({ id, ...columns(p) }),
  );
  logActivity("product.created", id, actor, { name: p.name });
  return id;
}

/** `expectedStock` is the stock the form was opened with, so an edit never undoes an order placed meanwhile. */
export function updateProduct(id: string, p: ProductInput, expectedStock: number, actor: string) {
  const db = getDb();
  db.transaction(() => {
    const cur = db.prepare("SELECT stock_quantity, price_cents FROM products WHERE id = ?").get(id) as { stock_quantity: number; price_cents: number } | undefined;
    if (!cur) throw new AppError(404, "not_found", "That product no longer exists.");
    if (cur.stock_quantity !== expectedStock)
      throw new AppError(409, "stale", `Stock changed to ${cur.stock_quantity} while you were editing. Reload the page, then save again.`, { stock: `Now ${cur.stock_quantity}.` });
    uniqueSlug(() =>
      db
        .prepare(
          `UPDATE products SET slug=@slug, name=@name, description=@description, category=@category, price_cents=@price, stock_quantity=@stock,
           active=@active, tags=@tags, specs=@specs, image_path=@image, updated_at=@t WHERE id=@id`,
        )
        .run({ id, ...columns(p) }),
    );
    logActivity("product.updated", id, actor, { name: p.name, stock_from: cur.stock_quantity, stock_to: p.stock, price_from: cur.price_cents, price_to: p.price });
  }).immediate();
}

export function setHandoffState(id: string, state: "new" | "resolved", actor: string) {
  const r = getDb().prepare("UPDATE handoffs SET state = ?, resolved_at = ? WHERE id = ?").run(state, state === "resolved" ? now() : null, id);
  if (!r.changes) throw new AppError(404, "not_found", "That request no longer exists.");
  logActivity("handoff.state", id, actor, { state });
}

export function dashboard() {
  const db = getDb();
  const one = (sql: string, ...a: unknown[]) => db.prepare(sql).pluck().get(...a) as number;
  const days = Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10));
  const rows = db
    .prepare("SELECT substr(created_at,1,10) AS day, SUM(subtotal_cents) AS cents, COUNT(*) AS orders FROM orders WHERE order_status <> 'cancelled' AND created_at >= ? GROUP BY day")
    .all(days[0]) as { day: string; cents: number; orders: number }[];
  return {
    totalCents: one("SELECT COALESCE(SUM(subtotal_cents),0) FROM orders WHERE order_status <> 'cancelled'"),
    orders: one("SELECT COUNT(*) FROM orders"),
    sampleOrders: one("SELECT COUNT(*) FROM orders WHERE session_id = 'seed'"),
    open: one("SELECT COUNT(*) FROM orders WHERE order_status IN ('placed','processing')"),
    activeProducts: one("SELECT COUNT(*) FROM products WHERE active = 1"),
    newHandoffs: one("SELECT COUNT(*) FROM handoffs WHERE state = 'new'"),
    series: days.map((d) => rows.find((r) => r.day === d) ?? { day: d, cents: 0, orders: 0 }),
    byStatus: db.prepare("SELECT order_status AS status, COUNT(*) AS n FROM orders GROUP BY order_status").all() as { status: OrderStatus; n: number }[],
    lowStock: db.prepare("SELECT id, name, stock_quantity AS stock FROM products WHERE active = 1 AND stock_quantity <= ? ORDER BY stock_quantity, name").all(LOW_STOCK) as { id: string; name: string; stock: number }[],
  };
}

export function assistantStats() {
  const db = getDb();
  const one = (sql: string) => db.prepare(sql).pluck().get() as number;
  return {
    conversations: one("SELECT COUNT(*) FROM assistant_sessions"),
    questions: one("SELECT COUNT(*) FROM assistant_messages WHERE role = 'user'"),
    intents: db.prepare("SELECT intent, COUNT(*) AS n FROM assistant_messages WHERE role = 'assistant' GROUP BY intent ORDER BY n DESC, intent").all() as { intent: string; n: number }[],
    modes: db.prepare("SELECT mode, COUNT(*) AS n FROM assistant_messages WHERE role = 'assistant' GROUP BY mode").all() as { mode: string; n: number }[],
    handoffs: db.prepare("SELECT id, message, contact, state, created_at AS createdAt FROM handoffs ORDER BY state, created_at DESC LIMIT 50").all() as { id: string; message: string; contact: string | null; state: "new" | "resolved"; createdAt: string }[],
  };
}

export function recentActivity(limit = 8) {
  return (db => db.prepare("SELECT id, action, actor, metadata, created_at AS createdAt FROM activity ORDER BY id DESC LIMIT ?").all(limit))(getDb()) as { id: number; action: string; actor: string; metadata: string; createdAt: string }[];
}
