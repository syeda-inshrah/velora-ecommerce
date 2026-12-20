"use client";

import Link from "next/link";
import { CartLines, CartTotal } from "./cart-lines";
import { Drawer } from "./drawer";
import { useStore } from "./store";

export function CartDrawer() {
  const { cart, panel, open, close: closePanel } = useStore();
  const close = () => closePanel("cart");
  return (
    <Drawer open={panel === "cart"} onClose={close} title="Your cart">
      {cart.lines.length === 0 ? (
        <div className="empty">
          <p className="empty-title">Nothing here yet.</p>
          <p>Add something from the collection, or describe what you need to Velora.</p>
          <Link className="btn" href="/shop" onClick={close}>Shop collection</Link>
          <button type="button" className="link-btn" onClick={() => open("chat")}>Ask Velora</button>
        </div>
      ) : (
        <>
          <div className="drawer-scroll"><CartLines onNavigate={close} /></div>
          <div className="drawer-foot">
            <CartTotal />
            {cart.canCheckout ? <Link className="btn wide" href="/checkout" onClick={close}>Check out</Link> : <p className="error">Resolve the notes above to check out.</p>}
            <Link className="text-link center" href="/cart" onClick={close}>View full cart</Link>
          </div>
        </>
      )}
    </Drawer>
  );
}
