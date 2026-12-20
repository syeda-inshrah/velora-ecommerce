"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { OrderStatus } from "@/lib/types";
import { api, messageOf } from "../api";

const VERB: Record<OrderStatus, string> = { placed: "", processing: "Start processing", shipped: "Mark shipped", delivered: "Mark delivered", cancelled: "Cancel order" };

export function OrderActions({ id, reference, status, next }: { id: string; reference: string; status: OrderStatus; next: OrderStatus[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  async function go(to: OrderStatus) {
    setBusy(true); setError("");
    try { await api(`/api/admin/orders/${id}`, "PATCH", { from: status, to }); } catch (e) { setError(messageOf(e)); } finally { setBusy(false); setConfirming(false); router.refresh(); }
  }
  if (!next.length) return <span className="tag">No further changes</span>;
  return (
    <div className="actions">
      {confirming ? (
        <><button type="button" className="btn small" disabled={busy} onClick={() => go("cancelled")}>Yes, cancel it</button><button type="button" className="link-btn" onClick={() => setConfirming(false)}>Keep it</button></>
      ) : next.map((s) => (
        <button key={s} type="button" className={s === "cancelled" ? "link-btn" : "btn small"} disabled={busy} aria-label={`${VERB[s]}, ${reference}`} onClick={() => (s === "cancelled" ? setConfirming(true) : go(s))}>{VERB[s]}</button>
      ))}
      <p className="error" role="alert">{error}</p>
    </div>
  );
}
