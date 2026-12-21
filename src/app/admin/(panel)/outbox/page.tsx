import { env } from "@/lib/env";
import { requireAdmin } from "@/lib/http";
import { listOutbox } from "@/lib/outbox";

const LABEL: Record<string, string> = { simulated: "Saved, not sent", queued: "Queued", sent: "Sent", failed: "Failed" };

export default async function Outbox() {
  await requireAdmin();
  const items = await listOutbox();
  const live = env().transport === "smtp";
  return (
    <>
      <div className="ad-top"><div><h1>Emails</h1><p className="ad-note">{live ? "SMTP is on. Every message goes to the owner's test inbox, never to a shopper." : "Safe demo mode. Emails are written here when an order is placed, shipped, delivered or cancelled. Nothing leaves this computer."}</p></div></div>
      {items.length ? items.map((m) => (
        <section className="panel" key={m.id} data-testid="email">
          <h2>{m.subject}</h2>
          <p><span className="pill" data-s={m.status}>{LABEL[m.status] ?? m.status}</span></p>
          <p className="tag">{m.status === "simulated" ? "Would go to" : "To"} {m.recipient}, {new Date(m.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" })}</p>
          {m.status === "failed" && m.error && <p className="error">{m.error}</p>}
          {m.channel === "email" && <details><summary><span className="text-link">Read the email</span></summary><iframe className="mail" sandbox="" title={m.subject} srcDoc={m.body} loading="lazy" /></details>}
        </section>
      )) : <section className="panel"><p>No emails yet. Place a demo order and its confirmation appears here.</p></section>}
    </>
  );
}
