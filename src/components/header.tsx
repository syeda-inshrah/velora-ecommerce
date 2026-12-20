"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useStore } from "./store";

export function Header() {
  const { cart, open } = useStore();
  const path = usePathname();
  const at = (p: string) => (path.startsWith(p) ? "page" : undefined);
  return (
    <header className={`header ${path === "/" ? "over" : ""}`}>
      <div className="header-in">
        <Link href="/" className="wordmark" aria-label="Velora home">Velora</Link>
        <nav aria-label="Main">
          <Link href="/shop" aria-current={at("/shop") ?? at("/products")}>Shop</Link>
          <Link href="/orders" aria-current={at("/orders")}>Orders</Link>
          <button type="button" className="nav-ask" onClick={() => open("chat")}>Ask Velora</button>
          <button type="button" onClick={() => open("cart")} aria-label={`Open cart, ${cart.count} ${cart.count === 1 ? "item" : "items"}`}>
            Cart<span key={cart.count} className="count" data-testid="cart-count">{cart.count}</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
