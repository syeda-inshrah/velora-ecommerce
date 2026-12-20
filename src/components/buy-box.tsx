"use client";

import { useEffect, useState } from "react";
import { MAX_QTY } from "@/lib/types";
import { api, messageOf } from "./api";
import { Quantity } from "./quantity";
import { useStore } from "./store";

export function BuyBox({ id, name, stock }: { id: string; name: string; stock: number }) {
  const { add, open, ask, cart } = useStore();
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inCart = cart.lines.find((l) => l.productId === id)?.quantity ?? 0;
  const left = Math.max(0, Math.min(MAX_QTY, stock) - inCart);

  // Remembered for this browser only, so recommendations can follow what was opened.
  useEffect(() => { api("/api/views", "POST", { productId: id }).catch(() => {}); }, [id]);

  async function submit() {
    setBusy(true); setError("");
    try { await add(id, Math.min(qty, left)); setQty(1); open("cart"); } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }
  if (stock === 0)
    return (
      <div className="buy">
        <button className="btn wide" disabled>Sold out</button>
        <button type="button" className="link-btn" onClick={() => ask(`What goes well with the ${name}?`)}>Ask for something similar</button>
      </div>
    );
  return (
    <div className="buy">
      <div className="buy-row">
        <Quantity label="Quantity" value={Math.min(qty, Math.max(1, left))} max={left} onChange={setQty} disabled={left === 0} />
        <button type="button" className="btn wide" onClick={submit} disabled={busy || left === 0}>{busy ? "Adding…" : "Add to cart"}</button>
      </div>
      {inCart > 0 && <p className="muted">{left === 0 ? `All ${inCart} you can have are in your cart.` : `${inCart} in your cart.`}</p>}
      <p className="error" role="alert">{error}</p>
    </div>
  );
}
