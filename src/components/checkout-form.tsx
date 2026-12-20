"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { formatCents } from "@/lib/money";
import { api, ApiError, messageOf } from "./api";
import { CartTotal } from "./cart-lines";
import { Field } from "./field";
import { useStore } from "./store";

export function CheckoutForm({ enabled }: { enabled: boolean }) {
  const { cart, refresh } = useStore();
  const router = useRouter();
  const [v, setV] = useState({ name: "", email: "" });
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // One key per attempt to buy. A retry after a lost response returns the same order.
  const key = useRef<string | null>(null);
  const set = (k: "name" | "email") => (e: React.ChangeEvent<HTMLInputElement>) => setV((s) => ({ ...s, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    key.current ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    setBusy(true); setError(""); setFields({});
    try {
      const r = await api<{ reference: string }>("/api/checkout", "POST", { ...v, idempotencyKey: key.current, expectedSubtotalCents: cart.subtotalCents });
      setDone(true);
      router.push(`/checkout/complete?ref=${encodeURIComponent(r.reference)}`);
      await refresh();
    } catch (x) {
      setBusy(false);
      const fe = x instanceof ApiError ? x.fields : {};
      setFields(fe);
      if (!Object.keys(fe).length) setError(messageOf(x));
      if (x instanceof ApiError && x.status === 409) await refresh().catch(() => {});
    }
  }

  if (done) return <div className="wrap page"><h1>Placing your demo order…</h1></div>;
  if (!enabled) return <div className="wrap page"><h1>Checkout is turned off</h1><p>Demo checkout is disabled on this server.</p></div>;
  if (!cart.lines.length) return <div className="wrap page empty"><h1>Your cart is empty</h1><p>Add a piece from the collection to try the demo checkout.</p><Link className="btn" href="/shop">Shop collection</Link></div>;
  return (
    <div className="wrap page two-col">
      <form onSubmit={submit} noValidate className="checkout">
        <h1>Demo checkout</h1>
        <p className="notice"><strong>No payment is collected.</strong> Use made-up details. The order is saved in this demo and nothing is shipped.</p>
        <Field label="Name" name="name" value={v.name} onChange={set("name")} autoComplete="off" error={fields.name} />
        <Field label="Email" name="email" type="email" value={v.email} onChange={set("email")} autoComplete="off" hint="You will need it to track the order." error={fields.email} />
        <button type="button" className="link-btn" onClick={() => setV({ name: "Sam Sample", email: "sam@example.com" })}>Fill in sample details</button>
        <button className="btn wide" disabled={busy || !cart.canCheckout}>{busy ? "Placing order…" : "Place demo order"}</button>
        <p className="error" role="alert">{error || (!cart.canCheckout ? "An item in your cart is no longer available in that quantity. Update your cart first." : "")}</p>
      </form>
      <aside aria-label="Order summary">
        <ul className="lines compact">
          {cart.lines.map((l) => (
            <li key={l.productId} className="line">
              <span className="line-img"><Image src={l.imagePath} alt="" width={64} height={80} /></span>
              <div className="line-body"><div className="line-top"><span>{l.name} × {l.quantity}</span><span>{formatCents(l.lineCents)}</span></div>{l.issue && <p className="error">{l.issue}</p>}</div>
            </li>
          ))}
        </ul>
        <CartTotal />
        <Link className="text-link" href="/cart">Edit cart</Link>
      </aside>
    </div>
  );
}
