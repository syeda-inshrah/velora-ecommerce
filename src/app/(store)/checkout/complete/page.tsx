import type { Metadata } from "next";
import Link from "next/link";
import { OrderDetails } from "@/components/order-view";
import { env } from "@/lib/env";
import { readSession } from "@/lib/http";
import { orderForSession } from "@/lib/orders";

export const metadata: Metadata = { title: "Demo order placed" };

export default async function Complete({ searchParams }: { searchParams: Promise<{ ref?: string | string[] }> }) {
  const { ref } = await searchParams;
  const order = typeof ref === "string" ? await orderForSession(await readSession(), ref) : null;
  if (!order)
    return <div className="wrap page empty"><h1>That order isn&apos;t in this browser</h1><p>Look it up with its reference and the email used at checkout.</p><Link className="btn" href="/orders">Track a demo order</Link></div>;
  return (
    <div className="wrap page narrow">
      <h1>Your demo order is placed</h1>
      <p className="lead">Keep the reference below. With your email, it opens this order from any browser.{env().transport === "outbox" ? " A confirmation email was written to the local demo outbox, and nothing was sent." : ""}</p>
      <OrderDetails order={order} />
      <div className="row"><Link className="btn" href="/shop">Keep shopping</Link><Link className="text-link" href="/orders">Track an order</Link></div>
    </div>
  );
}
