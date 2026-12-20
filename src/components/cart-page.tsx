"use client";

import Link from "next/link";
import { CartLines, CartTotal } from "./cart-lines";
import { useStore } from "./store";

export function CartPage() {
  const { cart } = useStore();
  return (
    <div className="wrap page two-col">
      <div>
        <h1>Your cart</h1>
        {cart.lines.length ? <CartLines /> : (
          <div className="empty"><p className="empty-title">Nothing here yet.</p><p>Pieces you add stay here for 30 days in this browser.</p><Link className="btn" href="/shop">Shop collection</Link></div>
        )}
      </div>
      {cart.lines.length > 0 && (
        <aside aria-label="Summary">
          <CartTotal />
          {cart.canCheckout ? <Link className="btn wide" href="/checkout">Check out</Link> : <p className="error">Resolve the notes on your items to check out.</p>}
        </aside>
      )}
    </div>
  );
}
