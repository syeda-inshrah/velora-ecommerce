import { createHmac } from "node:crypto";
import { getDb, now } from "./db";
import { env } from "./env";
import { formatCents } from "./money";
import { randomId } from "./tokens";
import type { OrderStatus } from "./types";

type Row = { id: string; channel: "email" | "webhook"; recipient: string; subject: string; body: string; body_text: string; status: string };
type OrderRow = { id: string; public_reference: string; customer_name: string; customer_email: string; order_status: OrderStatus; subtotal_cents: number };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const COPY: Partial<Record<OrderStatus, { subject: string; heading: string; body: string }>> = {
  placed: { subject: "Your demo order is placed", heading: "Your demo order is placed", body: "This is a demonstration. No payment was taken and nothing will be shipped." },
  shipped: { subject: "Your demo order has shipped", heading: "Your demo order has shipped", body: "The status changed in the demo. There is no real parcel." },
  delivered: { subject: "Your demo order is delivered", heading: "Your demo order is delivered", body: "The status changed in the demo. There is no real parcel." },
  cancelled: { subject: "Your demo order is cancelled", heading: "Your demo order is cancelled", body: "No payment was taken, so there is nothing to refund." },
};

function render(o: OrderRow, items: { name: string; q: number; c: number }[], c: { heading: string; body: string }) {
  const link = `${env().origin}/orders`;
  const rows = items
    .map((i) => `<tr><td style="padding:10px 0;border-bottom:1px solid #e3dccf">${esc(i.name)} &times; ${i.q}</td><td align="right" style="padding:10px 0;border-bottom:1px solid #e3dccf">${formatCents(i.c * i.q)}</td></tr>`)
    .join("");
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><body style="margin:0;background:#f7f4ed;color:#222523;font:16px/1.6 Georgia,serif"><table role="presentation" width="100%"><tr><td align="center" style="padding:40px 20px"><table role="presentation" width="100%" style="max-width:520px"><tr><td>
<p style="font-size:22px;margin:0 0 36px">Velora</p><h1 style="font-size:30px;line-height:1.2;font-weight:400;margin:0 0 14px">${esc(c.heading)}</h1>
<p style="margin:0 0 24px">Hello ${esc(o.customer_name)}. ${esc(c.body)}</p><p style="margin:0 0 8px">Order reference: <strong>${o.public_reference}</strong></p>
<table role="presentation" width="100%" style="border-collapse:collapse;margin:16px 0">${rows}<tr><td style="padding:12px 0"><strong>Demo total</strong></td><td align="right"><strong>${formatCents(o.subtotal_cents)}</strong></td></tr></table>
<p><a href="${esc(link)}" style="color:#4a5a38">Track this order</a> with the reference above and the email you entered.</p>
<p style="font-size:13px;color:#6b665c;margin-top:40px">Velora is a fictional store made for demonstration by Axonvia.</p></td></tr></table></td></tr></table></body></html>`;
  const text = `${c.heading}\n\nHello ${o.customer_name}. ${c.body}\n\nOrder reference: ${o.public_reference}\n${items.map((i) => `${i.name} x ${i.q}  ${formatCents(i.c * i.q)}`).join("\n")}\nDemo total: ${formatCents(o.subtotal_cents)}\n\nTrack this order: ${link}\n\nVelora is a fictional store made for demonstration by Axonvia.`;
  return { html, text };
}

/**
 * Records the messages for an order's current status. Runs inside the caller's transaction,
 * so an order and its receipt are saved together. The dedupe key allows one message per status.
 */
export function queueOrderMessages(orderId: string): string[] {
  const db = getDb();
  const e = env();
  const o = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as OrderRow;
  const items = db.prepare("SELECT name_snapshot AS name, quantity AS q, price_cents_snapshot AS c FROM order_items WHERE order_id = ?").all(orderId) as { name: string; q: number; c: number }[];
  const t = now();
  const ids: string[] = [];
  const insert = db.prepare(
    `INSERT INTO outbox (id, dedupe_key, channel, template, order_id, recipient, subject, body, body_text, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(dedupe_key) DO NOTHING`,
  );
  const add = (...v: [string, "email" | "webhook", string, string, string, string, string, "simulated" | "queued"]) => {
    const [key, channel, template, recipient, subject, body, text, status] = v;
    const id = randomId("msg");
    if (insert.run(id, key, channel, template, orderId, recipient, subject, body, text, status, t, t).changes && status === "queued") ids.push(id);
  };

  const copy = COPY[o.order_status];
  if (copy) {
    const r = render(o, items, copy);
    // Over SMTP every message goes to the owner's test inbox. The shopper address is never used.
    const live = e.transport === "smtp" && !!e.testRecipient && !!e.smtp.host;
    add(`email:${orderId}:${o.order_status}`, "email", `order-${o.order_status}`, live ? e.testRecipient : o.customer_email, copy.subject, r.html, r.text, live ? "queued" : "simulated");
  }
  if (o.order_status === "placed" && e.webhookUrl && e.webhookSecret) {
    const body = JSON.stringify({ event_id: `evt_${orderId}`, type: "demo.order.placed", order_id: orderId, demo: true, status: o.order_status, total_cents: o.subtotal_cents, timestamp: t });
    add(`webhook:${orderId}:placed`, "webhook", "order-placed", "n8n webhook", "demo.order.placed", body, body, "queued");
  }
  return ids;
}

/** Sends queued messages, at most one attempt each. "Sent" is recorded only after the provider accepts. */
export async function deliver(ids: string[]) {
  const db = getDb();
  const e = env();
  for (const id of ids) {
    // Claim first: two workers can never send the same message.
    const row = db.prepare("UPDATE outbox SET error = 'in progress', updated_at = ? WHERE id = ? AND status = 'queued' AND error IS NULL RETURNING *").get(now(), id) as Row | undefined;
    if (!row) continue;
    try {
      if (row.channel === "email") {
        const { createTransport } = await import("nodemailer");
        const tx = createTransport({ host: e.smtp.host, port: e.smtp.port, secure: e.smtp.port === 465, auth: e.smtp.user ? { user: e.smtp.user, pass: e.smtp.pass } : undefined, connectionTimeout: 8000, socketTimeout: 10000 });
        const r = await tx.sendMail({ from: e.smtp.from, to: e.testRecipient, subject: `[Demo] ${row.subject}`, html: row.body, text: row.body_text });
        if (!r.accepted.length) throw new Error("The mail server did not accept the recipient");
      } else {
        const ts = String(Math.floor(Date.now() / 1000));
        const signature = createHmac("sha256", e.webhookSecret).update(`${ts}.${row.body}`).digest("hex");
        const r = await fetch(e.webhookUrl, { method: "POST", body: row.body, redirect: "error", signal: AbortSignal.timeout(6000), headers: { "content-type": "application/json", "x-velora-timestamp": ts, "x-velora-signature": `sha256=${signature}` } });
        if (!r.ok) throw new Error(`The webhook answered ${r.status}`);
      }
      db.prepare("UPDATE outbox SET status = 'sent', error = NULL, updated_at = ? WHERE id = ?").run(now(), id);
    } catch (err) {
      db.prepare("UPDATE outbox SET status = 'failed', error = ?, updated_at = ? WHERE id = ?").run((err instanceof Error ? err.message : "Unknown error").slice(0, 200), now(), id);
    }
  }
}

export type OutboxItem = { id: string; channel: string; template: string; recipient: string; subject: string; body: string; status: string; error: string | null; createdAt: string };
export function listOutbox(limit = 50): OutboxItem[] {
  return getDb().prepare("SELECT id, channel, template, recipient, subject, body, status, error, created_at AS createdAt FROM outbox ORDER BY created_at DESC, rowid DESC LIMIT ?").all(limit) as OutboxItem[];
}
