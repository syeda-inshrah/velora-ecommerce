"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CartProposal, ChatMessage } from "@/lib/assistant/types";
import { formatCents } from "@/lib/money";
import { api, ApiError, messageOf } from "./api";
import { Drawer } from "./drawer";
import { OrderLookup } from "./order-lookup";
import { useStore } from "./store";

const STARTERS = ["Find a gift under $60", "What is your delivery policy?", "Where is my demo order?"];
type Local = Omit<ChatMessage, "id" | "mode"> & { id: number | string; mode?: ChatMessage["mode"] };

export function ChatDrawer() {
  const { panel, open, close: closePanel, pendingQuestion, takeQuestion } = useStore();
  const [messages, setMessages] = useState<Local[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; retry: string | null } | null>(null);
  const [draft, setDraft] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const isOpen = panel === "chat";
  // At checkout the floating button would cover the order total. The header link stays.
  const atCheckout = usePathname() === "/checkout";
  const close = () => closePanel("chat");

  useEffect(() => {
    if (!isOpen || loaded) return;
    let live = true;
    api<{ messages: ChatMessage[] }>("/api/chat")
      .then((r) => live && setMessages(r.messages))
      .catch(() => {})
      .finally(() => live && setLoaded(true));
    return () => { live = false; };
  }, [isOpen, loaded]);

  const send = useCallback(async (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    const temp = `t${Date.now()}`;
    setBusy(true); setError(null); setDraft("");
    setMessages((m) => [...m, { id: temp, role: "user", text }]);
    try {
      const r = await api<{ user: ChatMessage; reply: ChatMessage }>("/api/chat", "POST", { message: text });
      setMessages((m) => [...m.filter((x) => x.id !== temp), r.user, r.reply]);
    } catch (e) {
      setMessages((m) => m.filter((x) => x.id !== temp));
      setDraft(text);
      setError({ text: messageOf(e), retry: e instanceof ApiError && e.status === 400 ? null : text });
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || !loaded || !pendingQuestion || busy) return;
    const q = pendingQuestion;
    const id = setTimeout(() => { takeQuestion(); void send(q); });
    return () => clearTimeout(id);
  }, [isOpen, loaded, pendingQuestion, busy, takeQuestion, send]);

  useEffect(() => {
    if (isOpen && loaded) input.current?.focus();
  }, [isOpen, loaded]);
  useEffect(() => {
    const el = log.current;
    // Show the start of a new answer rather than its end: cards can be taller than the panel.
    const last = el?.querySelector<HTMLElement>(".msg:last-of-type");
    if (el && last && isOpen) el.scrollTo({ top: busy ? el.scrollHeight : last.offsetTop - 80, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [messages, busy, isOpen]);

  const last = messages.at(-1);
  const chips = messages.length === 0 ? STARTERS : last?.role === "assistant" ? (last.suggestions ?? []) : [];
  return (
    <>
      {!atCheckout && <button type="button" className="fab" onClick={() => open("chat")} aria-haspopup="dialog">Ask Velora</button>}
      <Drawer
        open={isOpen}
        onClose={close}
        title="Ask Velora"
        className="chat"
        headerExtra={messages.length > 0 && <button type="button" className="link-btn" disabled={busy} onClick={async () => { try { await api("/api/chat", "DELETE"); setMessages([]); setError(null); } catch (e) { setError({ text: messageOf(e), retry: null }); } }}>Clear chat</button>}
      >
        <div className="chat-log" ref={log} role="log" aria-live="polite" aria-busy={busy} tabIndex={0} aria-label="Conversation">
          <div className="chat-intro">
            <p className="empty-title">What are you looking for?</p>
            <p className="muted">Demo assistant. It answers from this store&apos;s own catalogue and policies. Messages are saved with personal details removed.</p>
          </div>
          {messages.map((m) => <Message key={m.id} m={m} onClose={close} />)}
          {busy && <p className="thinking" role="status"><span className="sr">Velora is looking</span><i /><i /><i /></p>}
        </div>
        <div className="chat-foot">
          {chips.length > 0 && !busy && <div className="chips">{chips.map((c) => <button type="button" key={c} onClick={() => send(c)}>{c}</button>)}</div>}
          {error && <p className="error" role="alert">{error.text} {error.retry && <button type="button" className="link-btn" onClick={() => send(error.retry!)}>Try again</button>}</p>}
          <form onSubmit={(e) => { e.preventDefault(); if (!busy) void send(draft); }}>
            <label className="sr" htmlFor="chat-input">Message</label>
            <textarea id="chat-input" ref={input} rows={1} value={draft} maxLength={500} placeholder="A gift, a material, a budget" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
            <button className="btn" disabled={busy || !draft.trim()}>Send</button>
          </form>
        </div>
      </Drawer>
    </>
  );
}

function Message({ m, onClose }: { m: Local; onClose: () => void }) {
  return (
    <div className={`msg ${m.role}`} data-testid={`msg-${m.role}`}>
      <p><span className="sr">{m.role === "user" ? "You: " : "Velora: "}</span>{m.text}</p>
      {m.products && m.products.length > 0 && (
        <ul className="picks">
          {m.products.map((p) => (
            <li key={p.id}>
              <Link href={`/products/${p.slug}`} onClick={onClose} data-testid="chat-product">
                <Image src={p.imagePath} alt="" width={88} height={110} />
                <span>
                  <strong>{p.name}</strong>
                  <span>{formatCents(p.priceCents)}, {p.stock === 0 ? "sold out" : p.stock <= 5 ? `${p.stock} left` : "in stock"}</span>
                  {p.reason && <small>{p.reason}</small>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {m.proposal && <Proposal p={m.proposal} />}
      {m.form === "order-lookup" && <OrderLookup />}
      {m.form === "handoff" && <Handoff />}
      {m.mode === "groq" && <small className="muted">Written by an AI model from store data</small>}
    </div>
  );
}

function Proposal({ p }: { p: CartProposal }) {
  const { add, open } = useStore();
  const [state, setState] = useState<"idle" | "busy" | "added" | "dismissed">("idle");
  const [error, setError] = useState("");
  async function confirm() {
    setState("busy"); setError("");
    try { await add(p.productId, p.quantity); setState("added"); } catch (e) { setError(messageOf(e)); setState("idle"); }
  }
  return (
    <div className="proposal">
      <Image src={p.imagePath} alt="" width={88} height={110} />
      <div>
        <strong>{p.name} × {p.quantity}</strong>
        <span>{formatCents(p.lineCents)}</span>
        {state === "added" ? <p role="status">Added to your cart. <button type="button" className="link-btn" onClick={() => open("cart")}>View cart</button></p>
          : state === "dismissed" ? <p role="status">Not added.</p>
          : <div className="row"><button type="button" className="btn small" disabled={state === "busy"} onClick={confirm}>{state === "busy" ? "Adding…" : "Add to cart"}</button><button type="button" className="link-btn" onClick={() => setState("dismissed")}>Not now</button></div>}
        <p className="error" role="alert">{error}</p>
      </div>
    </div>
  );
}

function Handoff() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError("");
    try { await api("/api/handoffs", "POST", { message: f.get("message"), contact: f.get("contact") }); setSent(true); } catch (x) { setError(messageOf(x)); } finally { setBusy(false); }
  }
  if (sent) return <p role="status" className="notice">Note saved for the store admin.</p>;
  return (
    <form className="handoff" onSubmit={submit} noValidate>
      <div className="field"><label htmlFor="ho-m">Your note</label><textarea id="ho-m" name="message" rows={3} maxLength={600} /></div>
      <div className="field"><label htmlFor="ho-c">Email, if you want to leave one</label><input id="ho-c" name="contact" type="email" autoComplete="off" /></div>
      <button className="btn small" disabled={busy}>{busy ? "Sending…" : "Send note"}</button>
      <p className="error" role="alert">{error}</p>
    </form>
  );
}
