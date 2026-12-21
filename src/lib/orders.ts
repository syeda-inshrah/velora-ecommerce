import { logActivity } from "./activity";
import { getCart } from "./cart";
import { db, now, uniqueViolation } from "./db";
import { env } from "./env";
import { AppError } from "./errors";
import { queueOrderMessages } from "./outbox";
import { SEED_SESSION } from "./seed";
import { normalizeEmail, normalizeReference, randomId, randomReference, REFERENCE_PATTERN, safeEqual, verificationHash } from "./tokens";
import { STATUS_LABEL, TRANSITIONS, type OrderStatus, type OrderView } from "./types";

type OrderRow = {
  id: string; public_reference: string; session_id: string; customer_name: string; customer_email: string;
  order_status: OrderStatus; subtotal_cents: number; verification_hash: string; created_at: string;
};

export type CheckoutInput = { name: string; email: string; idempotencyKey: string; expectedSubtotalCents: number };
export type CheckoutResult = { reference: string; replayed: boolean; messageIds: string[] };

/**
 * Places a demo order. Stock, prices and the order are one transaction: either all of it
 * happens or none does. Repeating an idempotency key returns the first order unchanged.
 */
async function replay(sessionId: string, key: string): Promise<CheckoutResult | null> {
  const prior = await db.get<{ public_reference: string; session_id: string }>("SELECT public_reference, session_id FROM orders WHERE idempotency_key = ?", key);
  if (!prior) return null;
  if (prior.session_id !== sessionId) throw new AppError(409, "key_conflict", "This checkout could not be completed. Reload the page and try again.");
  return { reference: prior.public_reference, replayed: true, messageIds: [] };
}

export async function placeOrder(sessionId: string, input: CheckoutInput): Promise<CheckoutResult> {
  if (!env().demoMode) throw new AppError(403, "checkout_disabled", "Demo checkout is turned off on this server.");
  try {
    return await db.tx(async (): Promise<CheckoutResult> => {
      // Holding the cart row makes a double click wait for the first checkout, then replay it.
      await db.run("SELECT 1 FROM carts WHERE session_id = ? FOR UPDATE", sessionId);
      const prior = await replay(sessionId, input.idempotencyKey);
      if (prior) return prior;
      const cart = await getCart(sessionId);
      if (!cart.lines.length) throw new AppError(409, "empty_cart", "Your cart is empty.");
      const blocked = cart.lines.find((l) => l.issue);
      if (blocked) throw new AppError(409, "stock_changed", `${blocked.name}: ${blocked.issue}`);
      if (cart.subtotalCents !== input.expectedSubtotalCents)
        throw new AppError(409, "total_changed", "A price in your cart changed. Check the new total, then place the order again.");

      // The stock check is inside the UPDATE, so concurrent checkouts can never take more than there is.
      const t = now();
      for (const l of cart.lines)
        if ((await db.run("UPDATE products SET stock_quantity = stock_quantity - ?, updated_at = ? WHERE id = ? AND active = 1 AND stock_quantity >= ?", l.quantity, t, l.productId, l.quantity)) !== 1)
          throw new AppError(409, "stock_changed", `The ${l.name} sold out while you were checking out.`);

      const id = randomId("ord");
      const reference = randomReference();
      const email = normalizeEmail(input.email);
      await db.run(
        `INSERT INTO orders (id, public_reference, session_id, customer_name, customer_email, order_status, subtotal_cents, idempotency_key, verification_hash, created_at, updated_at)
         VALUES (?,?,?,?,?,'placed',?,?,?,?,?)`,
        id, reference, sessionId, input.name.trim(), email, cart.subtotalCents, input.idempotencyKey, verificationHash(reference, email), t, t,
      );
      for (const l of cart.lines) await db.run("INSERT INTO order_items VALUES (?,?,?,?,?)", id, l.productId, l.name, l.priceCents, l.quantity);
      await db.run("INSERT INTO order_events (order_id, from_status, to_status, actor, created_at) VALUES (?,NULL,'placed','shopper',?)", id, t);
      await db.run("DELETE FROM cart_items WHERE cart_id = (SELECT id FROM carts WHERE session_id = ?)", sessionId);
      await logActivity("order.placed", id, "shopper", { total_cents: cart.subtotalCents, items: cart.count });
      return { reference, replayed: false, messageIds: await queueOrderMessages(id) };
    });
  } catch (e) {
    // The same key committed by a parallel request: everything above rolled back, so answer with that order.
    if (uniqueViolation(e, "idempotency_key")) {
      const prior = await replay(sessionId, input.idempotencyKey);
      if (prior) return prior;
    }
    throw e;
  }
}

async function view(o: OrderRow): Promise<OrderView> {
  const [items, events] = await Promise.all([
    db.all<OrderView["items"][number]>("SELECT name_snapshot AS name, quantity, price_cents_snapshot AS \"priceCents\" FROM order_items WHERE order_id = ? ORDER BY name_snapshot", o.id),
    db.all<OrderView["events"][number]>("SELECT to_status AS status, created_at AS at FROM order_events WHERE order_id = ? ORDER BY id", o.id),
  ]);
  return {
    reference: o.public_reference,
    status: o.order_status,
    createdAt: o.created_at,
    subtotalCents: o.subtotal_cents,
    items,
    events,
  };
}

/** A wrong reference and a wrong email give exactly the same answer. */
export async function lookupOrder(reference: string, email: string): Promise<OrderView> {
  const ref = normalizeReference(reference);
  const row = REFERENCE_PATTERN.test(ref) ? await db.get<OrderRow>("SELECT * FROM orders WHERE public_reference = ?", ref) : undefined;
  const ok = safeEqual(verificationHash(ref, email), row?.verification_hash ?? "0".repeat(64));
  if (!row || !ok) throw new AppError(404, "order_not_found", "No demo order matches that reference and email. Check both and try again.");
  return view(row);
}

/** Confirmation page: only the browser session that placed the order may open it. */
export async function orderForSession(sessionId: string | null, reference: string): Promise<OrderView | null> {
  if (!sessionId || sessionId === SEED_SESSION) return null;
  const row = await db.get<OrderRow>("SELECT * FROM orders WHERE public_reference = ? AND session_id = ?", normalizeReference(reference), sessionId);
  return row ? view(row) : null;
}

// ---------------------------------------------------------------- admin
export type AdminOrder = OrderView & { id: string; customerName: string; customerEmail: string; sample: boolean; next: OrderStatus[] };

export async function adminOrders(status?: OrderStatus, limit = 100): Promise<AdminOrder[]> {
  const rows = status
    ? await db.all<OrderRow>("SELECT * FROM orders WHERE order_status = ? ORDER BY created_at DESC LIMIT ?", status, limit)
    : await db.all<OrderRow>("SELECT * FROM orders ORDER BY created_at DESC LIMIT ?", limit);
  return Promise.all(rows.map(async (o) => ({ ...(await view(o)), id: o.id, customerName: o.customer_name, customerEmail: o.customer_email, sample: o.session_id === SEED_SESSION, next: TRANSITIONS[o.order_status] })));
}

export async function changeStatus(orderId: string, to: OrderStatus, expected: OrderStatus, actor: string): Promise<{ messageIds: string[] }> {
  return db.tx(async () => {
      const o = await db.get<OrderRow>("SELECT * FROM orders WHERE id = ? FOR UPDATE", orderId);
      if (!o) throw new AppError(404, "not_found", "That order no longer exists.");
      if (o.order_status !== expected) throw new AppError(409, "stale", `This order is already ${STATUS_LABEL[o.order_status].toLowerCase()}. The page has been refreshed.`);
      if (!TRANSITIONS[o.order_status].includes(to))
        throw new AppError(409, "bad_transition", `An order that is ${STATUS_LABEL[o.order_status].toLowerCase()} cannot become ${STATUS_LABEL[to].toLowerCase()}.`);
      const t = now();
      await db.run("UPDATE orders SET order_status = ?, updated_at = ? WHERE id = ?", to, t, orderId);
      await db.run("INSERT INTO order_events (order_id, from_status, to_status, actor, created_at) VALUES (?,?,?,?,?)", orderId, expected, to, "admin", t);
      let restocked = 0;
      // Seeded sample orders never took stock, so cancelling one must not add any.
      if (to === "cancelled" && o.session_id !== SEED_SESSION) {
        const items = await db.all<{ product_id: string; quantity: number }>("SELECT product_id, quantity FROM order_items WHERE order_id = ?", orderId);
        for (const i of items) {
          await db.run("UPDATE products SET stock_quantity = stock_quantity + ?, updated_at = ? WHERE id = ?", i.quantity, t, i.product_id);
          restocked += i.quantity;
        }
      }
      await logActivity("order.status", orderId, actor, { from: expected, to, restocked });
      return { messageIds: await queueOrderMessages(orderId) };
    });
}
