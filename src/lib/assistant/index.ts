import { logActivity } from "../activity";
import { db, now } from "../db";
import { env } from "../env";
import { randomId } from "../tokens";
import { answerWithGroq } from "./groq";
import { redact } from "./redact";
import { answer } from "./rules";
import type { ChatMessage, ChatMode, Reply, SearchContext } from "./types";

/** Decided by the rules engine even when a model is available: these must never depend on a model. */
const RULES_ONLY = new Set(["refused", "handoff", "order.lookup", "cart.propose", "cart.unavailable", "cart.show"]);
const KEEP = 40;

async function chatSession(sessionId: string): Promise<string> {
  const t = now();
  return (await db.value<string>("INSERT INTO assistant_sessions VALUES (?,?,?,?) ON CONFLICT (session_id) DO UPDATE SET last_seen_at = excluded.last_seen_at RETURNING id", randomId("chat"), sessionId, t, t))!;
}

type Row = { id: number; role: "user" | "assistant"; content: string; payload: string | null; mode: ChatMode | null };
const rows = (sessionId: string) =>
  db.all<Row>("SELECT m.id, m.role, m.content, m.payload, m.mode FROM assistant_messages m JOIN assistant_sessions s ON s.id = m.assistant_session_id WHERE s.session_id = ? ORDER BY m.id", sessionId);

function toMessage(r: Row): ChatMessage {
  const { context: _context, intent: _intent, ...rest } = (r.payload ? JSON.parse(r.payload) : {}) as Partial<Reply>;
  void _context; void _intent;
  return { ...rest, id: r.id, role: r.role, text: r.content, mode: r.mode };
}

export const chatHistory = async (sessionId: string | null): Promise<ChatMessage[]> => (sessionId ? (await rows(sessionId)).map(toMessage) : []);

export async function chat(sessionId: string, raw: string): Promise<{ user: ChatMessage; reply: ChatMessage }> {
  const past = await rows(sessionId);
  let last: SearchContext | undefined;
  for (const r of past.slice(-6).reverse()) {
    const c = r.payload ? (JSON.parse(r.payload) as Reply).context : undefined;
    if (c) { last = c; break; }
  }

  let reply = await answer(raw, sessionId, last);
  let mode: ChatMode = "rules";
  const safe = redact(raw);
  if (env().provider === "groq" && !RULES_ONLY.has(reply.intent)) {
    try {
      reply = await answerWithGroq(safe, sessionId, past.slice(-6).map((r) => ({ role: r.role, content: r.content })));
      mode = "groq";
    } catch (e) {
      mode = "rules-fallback";
      await logActivity("assistant.fallback", null, "system", { reason: (e instanceof Error ? e.message : "unknown").slice(0, 120) });
    }
  }

  const { text, intent, ...payload } = reply;
  return db.tx(async () => {
    const id = await chatSession(sessionId);
    const ins = "INSERT INTO assistant_messages (assistant_session_id, role, content, payload, intent, mode, created_at) VALUES (?,?,?,?,?,?,?) RETURNING id, role, content, payload, mode";
    const user = (await db.get<Row>(ins, id, "user", safe, null, null, null, now()))!;
    const bot = (await db.get<Row>(ins, id, "assistant", text, JSON.stringify(payload), intent, mode, now()))!;
    await db.run("DELETE FROM assistant_messages WHERE assistant_session_id = ? AND id NOT IN (SELECT id FROM assistant_messages WHERE assistant_session_id = ? ORDER BY id DESC LIMIT ?)", id, id, KEEP);
    return { user: toMessage(user), reply: toMessage(bot) };
  });
}

export async function clearChat(sessionId: string) {
  await db.run("DELETE FROM assistant_sessions WHERE session_id = ?", sessionId);
}

export async function createHandoff(sessionId: string, message: string, contact: string | undefined) {
  const id = randomId("hnd");
  await db.run("INSERT INTO handoffs (id, session_id, message, contact, created_at) VALUES (?,?,?,?,?)", id, sessionId, message, contact || null, now());
  await logActivity("handoff.created", id, "shopper");
  return id;
}
