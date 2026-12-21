import Link from "next/link";
import { ChatDrawer } from "@/components/chat";
import { CartDrawer } from "@/components/cart-drawer";
import { Header } from "@/components/header";
import { SmoothScroll } from "@/components/smooth-scroll";
import { StoreProvider } from "@/components/store";
import { getCart } from "@/lib/cart";
import { readSession } from "@/lib/http";
import { CATEGORIES } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  const cart = await getCart(await readSession());
  return (
    <StoreProvider initialCart={cart}>
      <SmoothScroll />
      <a className="skip" href="#main">Skip to content</a>
      <Header />
      <main id="main" tabIndex={-1}>{children}</main>
      <footer className="footer">
        <div className="wrap footer-grid">
          <div>
            <p className="footer-mark">Velora</p>
            <p className="measure-s">Velora is a fictional store, made by Axonvia as a demonstration. The products are not real, no payment is taken and nothing is shipped.</p>
          </div>
          <nav aria-label="Shop">
            <h2>Shop</h2>
            <ul>{CATEGORIES.map((c) => <li key={c.id}><Link href={`/shop?category=${c.id}`}>{c.name}</Link></li>)}</ul>
          </nav>
          <nav aria-label="Help">
            <h2>Help</h2>
            <ul>
              <li><Link href="/orders">Track a demo order</Link></li>
              <li><Link href="/help">Delivery, returns and privacy</Link></li>
              <li><Link href="/admin">Store admin</Link></li>
            </ul>
          </nav>
        </div>
      </footer>
      <CartDrawer />
      <ChatDrawer />
    </StoreProvider>
  );
}
