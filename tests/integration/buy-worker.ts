// Runs in its own process so the concurrency test uses real, separate database connections.
import { getCart } from "../../src/lib/cart";
import { placeOrder } from "../../src/lib/orders";

const [session, key] = process.argv.slice(2) as [string, string];
try {
  placeOrder(session, { name: "Race Sample", email: "race@example.com", idempotencyKey: key, expectedSubtotalCents: getCart(session).subtotalCents });
  console.log("ok");
} catch (e) {
  console.log((e as { code?: string }).code ?? String(e));
}
