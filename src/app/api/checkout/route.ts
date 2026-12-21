import { after } from "next/server";
import { clientIp, ensureSession, readJson, route } from "@/lib/http";
import { placeOrder } from "@/lib/orders";
import { deliver } from "@/lib/outbox";
import { rateLimit } from "@/lib/ratelimit";
import { checkoutSchema } from "@/lib/schemas";

export const POST = route(async (req) => {
  await rateLimit("checkout", clientIp(req), 60, 10 * 60_000);
  const input = await readJson(req, checkoutSchema);
  const r = await placeOrder(await ensureSession(), input);
  if (r.messageIds.length) after(() => deliver(r.messageIds));
  return { reference: r.reference, replayed: r.replayed };
});
