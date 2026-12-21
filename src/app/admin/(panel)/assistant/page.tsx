import { HandoffButton } from "@/components/admin/handoff-button";
import { assistantStats } from "@/lib/admin";
import { POLICIES } from "@/lib/assistant/policies";
import { env } from "@/lib/env";
import { requireAdmin } from "@/lib/http";

const INTENT: Record<string, string> = {
  gift: "Gift ideas", search: "Product search", "search.none": "Nothing found", recommend: "Personal picks", "cart.propose": "Cart suggestion", "cart.unavailable": "Out of stock", "cart.show": "Cart question",
  "cart.clarify": "Unclear product", "order.lookup": "Order lookup", handoff: "Asked for a person", refused: "Refused request", greeting: "Greeting", thanks: "Thanks", clarify: "Unclear question", chat: "Other",
};
const nameOf = (i: string) => INTENT[i] ?? (i.startsWith("policy") ? "Policy question" : "Product question");

export default async function Assistant() {
  await requireAdmin();
  const s = await assistantStats();
  const e = env();
  const groups = new Map<string, number>();
  for (const i of s.intents) groups.set(nameOf(i.intent), (groups.get(nameOf(i.intent)) ?? 0) + i.n);
  const topics = [...groups].sort((a, b) => b[1] - a[1]);
  const max = topics[0]?.[1] ?? 1;
  const ai = s.modes.find((m) => m.mode === "groq")?.n ?? 0;
  const fell = s.modes.find((m) => m.mode === "rules-fallback")?.n ?? 0;
  return (
    <>
      <div className="ad-top"><div><h1>Assistant</h1><p className="ad-note">{e.provider === "groq" && e.groqKey && e.groqModel ? `Groq is on (${e.groqModel}). It wrote ${ai} answers, and the built-in rules took over ${fell} times.` : "Running on built-in rules, with no AI provider connected."} Transcripts are not shown here.</p></div></div>
      <dl className="figures"><div><dt>Questions asked</dt><dd>{s.questions}</dd></div><div><dt>Conversations</dt><dd>{s.conversations}</dd></div><div><dt>Open notes</dt><dd>{s.handoffs.filter((h) => h.state === "new").length}</dd></div></dl>
      <div className="ad-cols">
        <section className="panel"><h2>Notes for a person</h2>
          {s.handoffs.length ? <ul className="handoffs">{s.handoffs.map((h) => <li key={h.id}><span className="pill" data-s={h.state}>{h.state === "new" ? "New" : "Resolved"}</span><p>{h.message}</p><p className="tag">{h.contact ? `Contact: ${h.contact}` : "No contact left"}</p><HandoffButton id={h.id} state={h.state} /></li>)}</ul> : <p>No notes yet. Shoppers can leave one from the chat.</p>}
        </section>
        <section className="panel"><h2>What people ask about</h2>
          {topics.length ? <ul className="bars">{topics.map(([n, c]) => <li key={n}><span><span>{n}</span><span>{c}</span></span><i style={{ width: `${(c / max) * 100}%` }} /></li>)}</ul> : <p>No questions yet.</p>}
        </section>
      </div>
      <section className="panel"><h2>Approved answers</h2><dl className="specs roomy" style={{ marginTop: 0 }}>{Object.values(POLICIES).map((p) => <div key={p.title}><dt>{p.title}</dt><dd>{p.text}</dd></div>)}</dl></section>
    </>
  );
}
