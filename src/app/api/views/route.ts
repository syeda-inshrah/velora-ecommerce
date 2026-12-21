import { recordView } from "@/lib/catalog";
import { clientIp, ensureSession, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { viewSchema } from "@/lib/schemas";

export const POST = route(async (req) => {
  await rateLimit("views", clientIp(req), 240, 60_000);
  const b = await readJson(req, viewSchema);
  await recordView(await ensureSession(), b.productId);
});
