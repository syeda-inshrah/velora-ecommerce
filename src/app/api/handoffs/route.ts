import { createHandoff } from "@/lib/assistant";
import { clientIp, ensureSession, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { handoffSchema } from "@/lib/schemas";

export const POST = route(async (req) => {
  rateLimit("handoff", clientIp(req), 10, 10 * 60_000);
  const b = await readJson(req, handoffSchema);
  createHandoff(await ensureSession(), b.message, b.contact);
});
