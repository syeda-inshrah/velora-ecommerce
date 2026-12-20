"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { formatCents } from "@/lib/money";
import { MAX_QTY } from "@/lib/types";
import { messageOf } from "./api";
import { Quantity } from "./quantity";
import { useStore } from "./store";

export function CartLines({ onNavigate }: { onNavigate?: () => void }) {
  const { cart, setQuantity, remove } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const run = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    setError("");
    try { await fn(); } catch (e) { setError(messageOf(e)); } finally { setBusy(null); }
  };
  return (
    <>
      <ul className="lines">
        {cart.lines.map((l) => (
          <li key={l.productId} className="line" aria-busy={busy === l.productId}>
            <Link href={`/products/${l.slug}`} onClick={onNavigate} tabIndex={-1} aria-hidden className="line-img"><Image src={l.imagePath} alt="" width={96} height={120} /></Link>
            <div className="line-body">
              <div className="line-top">
                <Link href={`/products/${l.slug}`} onClick={onNavigate}>{l.name}</Link>
                <span>{formatCents(l.lineCents)}</span>
              </div>
              {l.issue && <p className="error">{l.issue}</p>}
              <div className="line-top">
                <Quantity label={`Quantity of ${l.name}`} value={l.quantity} max={Math.min(MAX_QTY, l.stock)} disabled={busy !== null || !l.available} onChange={(n) => run(l.productId, () => setQuantity(l.productId, n))} />
                <button type="button" className="link-btn" aria-label={`Remove ${l.name}`} disabled={busy !== null} onClick={() => run(l.productId, () => remove(l.productId))}>Remove</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <p className="error" role="alert">{error}</p>
    </>
  );
}

export function CartTotal() {
  const { cart } = useStore();
  return (
    <dl className="totals">
      <div><dt>Delivery</dt><dd>Included</dd></div>
      <div className="grand"><dt>Demo total</dt><dd data-testid="subtotal">{formatCents(cart.subtotalCents)}</dd></div>
    </dl>
  );
}
