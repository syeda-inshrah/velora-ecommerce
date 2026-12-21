import { chat, chatHistory, clearChat } from "@/lib/assistant";
import { clientIp, ensureSession, readJson, readSession, route } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { chatSchema } from "@/lib/schemas";

export const GET = route(async () => ({ messages: await chatHistory(await readSession()) }));
export const POST = route(async (req) => {
  const b = await readJson(req, chatSchema);
  await rateLimit("chat-ip", clientIp(req), 60, 5 * 60_000);
  const session = await ensureSession();
  await rateLimit("chat", session, 30, 5 * 60_000);
  return chat(session, b.message);
});
export const DELETE = route(async () => {
  const s = await readSession();
  if (s) await clearChat(s);
});
