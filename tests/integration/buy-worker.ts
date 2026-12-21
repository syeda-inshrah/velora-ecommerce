// Runs in its own process, connected through DATABASE_URL like production, so the race uses real separate connections.
import { getCart } from "../../src/lib/cart";
import { closeDb } from "../../src/lib/db";
import { placeOrder } from "../../src/lib/orders";

const [session, key] = process.argv.slice(2) as [string, string];
void (async () => {
  try {
    await placeOrder(session, { name: "Race Sample", email: "race@example.com", idempotencyKey: key, expectedSubtotalCents: (await getCart(session)).subtotalCents });
    console.log("ok");
  } catch (e) {
    console.log((e as { code?: string }).code ?? String(e));
  }
  await closeDb();
})();
