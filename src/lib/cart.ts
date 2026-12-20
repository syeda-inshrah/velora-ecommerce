import { getDb, now } from "./db";
import { AppError } from "./errors";
import { randomId } from "./tokens";
import { MAX_QTY, type Cart, type CartLine } from "./types";

const TTL = 30 * 86_400_000;
export const EMPTY_CART: Cart = { lines: [], count: 0, subtotalCents: 0, canCheckout: false };

function cartId(sessionId: string, create: boolean): string | null {
  const db = getDb();
  const row = db.prepare("SELECT id, expires_at FROM carts WHERE session_id = ?").get(sessionId) as { id: string; expires_at: string } | undefined;
  if (row && row.expires_at > now()) return row.id;
  if (row) db.prepare("DELETE FROM carts WHERE id = ?").run(row.id);
  if (!create) return null;
  const id = randomId("crt");
  db.prepare("INSERT INTO carts VALUES (?,?,?,?)").run(id, sessionId, now(), new Date(Date.now() + TTL).toISOString());
  return id;
}

export function getCart(sessionId: string | null): Cart {
  const id = sessionId ? cartId(sessionId, false) : null;
  if (!id) return EMPTY_CART;
  const rows = getDb()
    .prepare(
      `SELECT p.id, p.slug, p.name, p.image_path, p.price_cents, p.stock_quantity, p.active, i.quantity
       FROM cart_items i JOIN products p ON p.id = i.product_id WHERE i.cart_id = ? ORDER BY i.added_at, p.name`,
    )
    .all(id) as { id: string; slug: string; name: string; image_path: string; price_cents: number; stock_quantity: number; active: number; quantity: number }[];
  const lines: CartLine[] = rows.map((r) => {
    const issue = !r.active
      ? "No longer available. Remove it to check out."
      : r.stock_quantity === 0
        ? "Sold out. Remove it to check out."
        : r.quantity > r.stock_quantity
          ? `Only ${r.stock_quantity} left. Lower the quantity to check out.`
          : null;
    return {
      productId: r.id, slug: r.slug, name: r.name, imagePath: r.image_path, priceCents: r.price_cents, quantity: r.quantity,
      stock: r.stock_quantity, available: r.active === 1 && r.stock_quantity > 0, lineCents: r.price_cents * r.quantity, issue,
    };
  });
  return {
    lines,
    count: lines.reduce((s, l) => s + l.quantity, 0),
    subtotalCents: lines.reduce((s, l) => s + l.lineCents, 0),
    canCheckout: lines.length > 0 && lines.every((l) => !l.issue),
  };
}

/** Checks product, quantity and stock. Throws the message a shopper should see. */
export function checkAddable(productId: string, total: number) {
  if (!Number.isInteger(total) || total < 1 || total > MAX_QTY) throw new AppError(400, "invalid_quantity", `Choose a quantity from 1 to ${MAX_QTY}.`);
  const p = getDb().prepare("SELECT name, stock_quantity, active FROM products WHERE id = ?").get(productId) as { name: string; stock_quantity: number; active: number } | undefined;
  if (!p || !p.active) throw new AppError(404, "not_found", "That product is no longer available.");
  if (p.stock_quantity === 0) throw new AppError(409, "out_of_stock", `The ${p.name} is sold out.`);
  if (total > p.stock_quantity) throw new AppError(409, "insufficient_stock", `Only ${p.stock_quantity} of the ${p.name} in stock.`);
}

const quantityInCart = (cart: string, productId: string) =>
  (getDb().prepare("SELECT quantity FROM cart_items WHERE cart_id = ? AND product_id = ?").pluck().get(cart, productId) as number | undefined) ?? 0;

export function currentQuantity(sessionId: string | null, productId: string) {
  const id = sessionId ? cartId(sessionId, false) : null;
  return id ? quantityInCart(id, productId) : 0;
}

export function addToCart(sessionId: string, productId: string, quantity: number): Cart {
  getDb().transaction(() => {
    if (!Number.isInteger(quantity) || quantity < 1) throw new AppError(400, "invalid_quantity", `Choose a quantity from 1 to ${MAX_QTY}.`);
    const id = cartId(sessionId, true)!;
    const total = quantityInCart(id, productId) + quantity;
    if (quantity <= MAX_QTY && total > MAX_QTY) throw new AppError(409, "cart_limit", `You can have up to ${MAX_QTY} of one product in the cart.`);
    checkAddable(productId, total);
    getDb().prepare("INSERT INTO cart_items VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET quantity = excluded.quantity").run(id, productId, total, now());
  }).immediate();
  return getCart(sessionId);
}

export function setQuantity(sessionId: string, productId: string, quantity: number): Cart {
  getDb().transaction(() => {
    const id = cartId(sessionId, false);
    if (!id || !quantityInCart(id, productId)) throw new AppError(404, "not_in_cart", "That product is not in your cart.");
    checkAddable(productId, quantity);
    getDb().prepare("UPDATE cart_items SET quantity = ? WHERE cart_id = ? AND product_id = ?").run(quantity, id, productId);
  }).immediate();
  return getCart(sessionId);
}

export function removeFromCart(sessionId: string, productId: string): Cart {
  const id = cartId(sessionId, false);
  if (id) getDb().prepare("DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?").run(id, productId);
  return getCart(sessionId);
}
