"use client";

import { useState } from "react";
import type { OrderView } from "@/lib/types";
import { api, ApiError, messageOf } from "./api";
import { Field } from "./field";
import { OrderDetails } from "./order-view";

export function OrderLookup() {
  const [order, setOrder] = useState<OrderView | null>(null);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true); setError(""); setFields({}); setOrder(null);
    try {
      setOrder(await api<OrderView>("/api/orders/lookup", "POST", { reference: f.get("reference"), email: f.get("email") }));
    } catch (x) {
      const fe = x instanceof ApiError ? x.fields : {};
      setFields(fe);
      if (!Object.keys(fe).length) setError(messageOf(x));
    } finally { setBusy(false); }
  }
  return (
    <div className="lookup">
      <form onSubmit={submit} noValidate>
        <Field name="reference" label="Order reference" placeholder="VL-XXXXX-XXXXX" autoComplete="off" autoCapitalize="characters" spellCheck={false} error={fields.reference} />
        <Field name="email" label="Email used at checkout" type="email" autoComplete="off" error={fields.email} />
        <button className="btn" disabled={busy}>{busy ? "Looking…" : "Find order"}</button>
        <p className="error" role="alert">{error}</p>
      </form>
      <div aria-live="polite">{order && <OrderDetails order={order} />}</div>
    </div>
  );
}
