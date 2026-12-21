import { db, now } from "./db";
import { AppError } from "./errors";
import { randomId } from "./tokens";
import { MAX_QTY, type Cart, type CartLine } from "./types";

const TTL = 30 * 86_400_000;
export const EMPTY_CART: Cart = { lines: [], count: 0, subtotalCents: 0, canCheckout: false };

/** With `lock`, the cart row is held until the transaction ends, so two requests cannot both change it. */
async function cartId(sessionId: string, create: boolean, lock = false): Promise<string | null> {
  const find = () => db.get<{ id: string; expires_at: string }>(`SELECT id, expires_at FROM carts WHERE session_id = ?${lock ? " FOR UPDATE" : ""}`, sessionId);
  const row = await find();
  if (row && row.expires_at > now()) return row.id;
  if (row) await db.run("DELETE FROM carts WHERE id = ?", row.id);
  if (!create) return null;
  await db.run("INSERT INTO carts VALUES (?,?,?,?) ON CONFLICT (session_id) DO NOTHING", randomId("crt"), sessionId, now(), new Date(Date.now() + TTL).toISOString());
  return (await find())!.id;
}

export async function getCart(sessionId: string | null): Promise<Cart> {
  const id = sessionId ? await cartId(sessionId, false) : null;
  if (!id) return EMPTY_CART;
  const rows = await db.all<{ id: string; slug: string; name: string; image_path: string; price_cents: number; stock_quantity: number; active: number; quantity: number }>(
    `SELECT p.id, p.slug, p.name, p.image_path, p.price_cents, p.stock_quantity, p.active, i.quantity
     FROM cart_items i JOIN products p ON p.id = i.product_id WHERE i.cart_id = ? ORDER BY i.added_at, p.name`,
    id,
  );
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
export async function checkAddable(productId: string, total: number) {
  if (!Number.isInteger(total) || total < 1 || total > MAX_QTY) throw new AppError(400, "invalid_quantity", `Choose a quantity from 1 to ${MAX_QTY}.`);
  const p = await db.get<{ name: string; stock_quantity: number; active: number }>("SELECT name, stock_quantity, active FROM products WHERE id = ?", productId);
  if (!p || !p.active) throw new AppError(404, "not_found", "That product is no longer available.");
  if (p.stock_quantity === 0) throw new AppError(409, "out_of_stock", `The ${p.name} is sold out.`);
  if (total > p.stock_quantity) throw new AppError(409, "insufficient_stock", `Only ${p.stock_quantity} of the ${p.name} in stock.`);
}

const quantityInCart = async (cart: string, productId: string) =>
  (await db.value<number>("SELECT quantity FROM cart_items WHERE cart_id = ? AND product_id = ?", cart, productId)) ?? 0;

export async function currentQuantity(sessionId: string | null, productId: string) {
  const id = sessionId ? await cartId(sessionId, false) : null;
  return id ? quantityInCart(id, productId) : 0;
}

export async function addToCart(sessionId: string, productId: string, quantity: number): Promise<Cart> {
  await db.tx(async () => {
    if (!Number.isInteger(quantity) || quantity < 1) throw new AppError(400, "invalid_quantity", `Choose a quantity from 1 to ${MAX_QTY}.`);
    const id = (await cartId(sessionId, true, true))!;
    const total = (await quantityInCart(id, productId)) + quantity;
    if (quantity <= MAX_QTY && total > MAX_QTY) throw new AppError(409, "cart_limit", `You can have up to ${MAX_QTY} of one product in the cart.`);
    await checkAddable(productId, total);
    await db.run("INSERT INTO cart_items VALUES (?,?,?,?) ON CONFLICT (cart_id, product_id) DO UPDATE SET quantity = excluded.quantity", id, productId, total, now());
  });
  return getCart(sessionId);
}

export async function setQuantity(sessionId: string, productId: string, quantity: number): Promise<Cart> {
  await db.tx(async () => {
    const id = await cartId(sessionId, false, true);
    if (!id || !(await quantityInCart(id, productId))) throw new AppError(404, "not_in_cart", "That product is not in your cart.");
    await checkAddable(productId, quantity);
    await db.run("UPDATE cart_items SET quantity = ? WHERE cart_id = ? AND product_id = ?", quantity, id, productId);
  });
  return getCart(sessionId);
}

export async function removeFromCart(sessionId: string, productId: string): Promise<Cart> {
  const id = await cartId(sessionId, false);
  if (id) await db.run("DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?", id, productId);
  return getCart(sessionId);
}
