import { clientIp, readJson, route } from "@/lib/http";
import { lookupOrder } from "@/lib/orders";
import { rateLimit } from "@/lib/ratelimit";
import { lookupSchema } from "@/lib/schemas";
import { normalizeReference } from "@/lib/tokens";

export const POST = route(async (req) => {
  await rateLimit("lookup-ip", clientIp(req), 20, 10 * 60_000);
  const b = await readJson(req, lookupSchema);
  await rateLimit("lookup-ref", normalizeReference(b.reference), 10, 10 * 60_000);
  return lookupOrder(b.reference, b.email);
});
