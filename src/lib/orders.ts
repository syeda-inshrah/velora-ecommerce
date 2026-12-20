import { logActivity } from "./activity";
import { getCart } from "./cart";
import { getDb, now } from "./db";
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
export function placeOrder(sessionId: string, input: CheckoutInput): CheckoutResult {
  if (!env().demoMode) throw new AppError(403, "checkout_disabled", "Demo checkout is turned off on this server.");
  const db = getDb();
  return db
    .transaction((): CheckoutResult => {
      const prior = db.prepare("SELECT public_reference, session_id FROM orders WHERE idempotency_key = ?").get(input.idempotencyKey) as { public_reference: string; session_id: string } | undefined;
      if (prior) {
        if (prior.session_id !== sessionId) throw new AppError(409, "key_conflict", "This checkout could not be completed. Reload the page and try again.");
        return { reference: prior.public_reference, replayed: true, messageIds: [] };
      }
      const cart = getCart(sessionId);
      if (!cart.lines.length) throw new AppError(409, "empty_cart", "Your cart is empty.");
      const blocked = cart.lines.find((l) => l.issue);
      if (blocked) throw new AppError(409, "stock_changed", `${blocked.name}: ${blocked.issue}`);
      if (cart.subtotalCents !== input.expectedSubtotalCents)
        throw new AppError(409, "total_changed", "A price in your cart changed. Check the new total, then place the order again.");

      const take = db.prepare("UPDATE products SET stock_quantity = stock_quantity - @q, updated_at = @t WHERE id = @id AND active = 1 AND stock_quantity >= @q");
      const t = now();
      for (const l of cart.lines)
        if (take.run({ id: l.productId, q: l.quantity, t }).changes !== 1) throw new AppError(409, "stock_changed", `The ${l.name} sold out while you were checking out.`);

      const id = randomId("ord");
      const reference = randomReference();
      const email = normalizeEmail(input.email);
      db.prepare(
        `INSERT INTO orders (id, public_reference, session_id, customer_name, customer_email, order_status, subtotal_cents, idempotency_key, verification_hash, created_at, updated_at)
         VALUES (?,?,?,?,?,'placed',?,?,?,?,?)`,
      ).run(id, reference, sessionId, input.name.trim(), email, cart.subtotalCents, input.idempotencyKey, verificationHash(reference, email), t, t);
      const item = db.prepare("INSERT INTO order_items VALUES (?,?,?,?,?)");
      for (const l of cart.lines) item.run(id, l.productId, l.name, l.priceCents, l.quantity);
      db.prepare("INSERT INTO order_events (order_id, from_status, to_status, actor, created_at) VALUES (?,NULL,'placed','shopper',?)").run(id, t);
      db.prepare("DELETE FROM cart_items WHERE cart_id = (SELECT id FROM carts WHERE session_id = ?)").run(sessionId);
      logActivity("order.placed", id, "shopper", { total_cents: cart.subtotalCents, items: cart.count });
      return { reference, replayed: false, messageIds: queueOrderMessages(id) };
    })
    .immediate();
}

function view(o: OrderRow): OrderView {
  const db = getDb();
  return {
    reference: o.public_reference,
    status: o.order_status,
    createdAt: o.created_at,
    subtotalCents: o.subtotal_cents,
    items: db.prepare("SELECT name_snapshot AS name, quantity, price_cents_snapshot AS priceCents FROM order_items WHERE order_id = ? ORDER BY name_snapshot").all(o.id) as OrderView["items"],
    events: db.prepare("SELECT to_status AS status, created_at AS at FROM order_events WHERE order_id = ? ORDER BY id").all(o.id) as OrderView["events"],
  };
}

/** A wrong reference and a wrong email give exactly the same answer. */
export function lookupOrder(reference: string, email: string): OrderView {
  const ref = normalizeReference(reference);
  const row = REFERENCE_PATTERN.test(ref) ? (getDb().prepare("SELECT * FROM orders WHERE public_reference = ?").get(ref) as OrderRow | undefined) : undefined;
  const ok = safeEqual(verificationHash(ref, email), row?.verification_hash ?? "0".repeat(64));
  if (!row || !ok) throw new AppError(404, "order_not_found", "No demo order matches that reference and email. Check both and try again.");
  return view(row);
}

/** Confirmation page: only the browser session that placed the order may open it. */
export function orderForSession(sessionId: string | null, reference: string): OrderView | null {
  if (!sessionId || sessionId === SEED_SESSION) return null;
  const row = getDb().prepare("SELECT * FROM orders WHERE public_reference = ? AND session_id = ?").get(normalizeReference(reference), sessionId) as OrderRow | undefined;
  return row ? view(row) : null;
}

// ---------------------------------------------------------------- admin
export type AdminOrder = OrderView & { id: string; customerName: string; customerEmail: string; sample: boolean; next: OrderStatus[] };

export function adminOrders(status?: OrderStatus, limit = 100): AdminOrder[] {
  const db = getDb();
  const rows = (status
    ? db.prepare("SELECT * FROM orders WHERE order_status = ? ORDER BY created_at DESC LIMIT ?").all(status, limit)
    : db.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT ?").all(limit)) as OrderRow[];
  return rows.map((o) => ({ ...view(o), id: o.id, customerName: o.customer_name, customerEmail: o.customer_email, sample: o.session_id === SEED_SESSION, next: TRANSITIONS[o.order_status] }));
}

export function changeStatus(orderId: string, to: OrderStatus, expected: OrderStatus, actor: string): { messageIds: string[] } {
  const db = getDb();
  return db
    .transaction(() => {
      const o = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as OrderRow | undefined;
      if (!o) throw new AppError(404, "not_found", "That order no longer exists.");
      if (o.order_status !== expected) throw new AppError(409, "stale", `This order is already ${STATUS_LABEL[o.order_status].toLowerCase()}. The page has been refreshed.`);
      if (!TRANSITIONS[o.order_status].includes(to))
        throw new AppError(409, "bad_transition", `An order that is ${STATUS_LABEL[o.order_status].toLowerCase()} cannot become ${STATUS_LABEL[to].toLowerCase()}.`);
      const t = now();
      db.prepare("UPDATE orders SET order_status = ?, updated_at = ? WHERE id = ?").run(to, t, orderId);
      db.prepare("INSERT INTO order_events (order_id, from_status, to_status, actor, created_at) VALUES (?,?,?,?,?)").run(orderId, expected, to, "admin", t);
      let restocked = 0;
      // Seeded sample orders never took stock, so cancelling one must not add any.
      if (to === "cancelled" && o.session_id !== SEED_SESSION) {
        const items = db.prepare("SELECT product_id, quantity FROM order_items WHERE order_id = ?").all(orderId) as { product_id: string; quantity: number }[];
        for (const i of items) {
          db.prepare("UPDATE products SET stock_quantity = stock_quantity + ?, updated_at = ? WHERE id = ?").run(i.quantity, t, i.product_id);
          restocked += i.quantity;
        }
      }
      logActivity("order.status", orderId, actor, { from: expected, to, restocked });
      return { messageIds: queueOrderMessages(orderId) };
    })
    .immediate();
}
