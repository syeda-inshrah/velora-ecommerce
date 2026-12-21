import Link from "next/link";
import { OrderActions } from "@/components/admin/order-actions";
import { requireAdmin } from "@/lib/http";
import { formatCents } from "@/lib/money";
import { adminOrders } from "@/lib/orders";
import { ORDER_STATUSES, STATUS_LABEL } from "@/lib/types";

export default async function Orders({ searchParams }: { searchParams: Promise<{ status?: string | string[] }> }) {
  await requireAdmin();
  const q = (await searchParams).status;
  const status = ORDER_STATUSES.find((s) => s === q);
  const orders = await adminOrders(status);
  return (
    <>
      <div className="ad-top"><div><h1>Orders</h1><p className="ad-note">Placed, processing, shipped, delivered. An order can be cancelled until it ships, and cancelling returns its stock.</p></div></div>
      <nav className="ad-tabs" aria-label="Filter by status">
        <Link href="/admin/orders" aria-current={!status ? "page" : undefined}>All</Link>
        {ORDER_STATUSES.map((s) => <Link key={s} href={`/admin/orders?status=${s}`} aria-current={s === status ? "page" : undefined}>{STATUS_LABEL[s]}</Link>)}
      </nav>
      <section className="panel table-wrap">
        {orders.length ? (
          <table>
            <thead><tr><th scope="col">Order</th><th scope="col">Shopper</th><th scope="col">Items</th><th scope="col" className="num">Total</th><th scope="col">Status</th><th scope="col">Change status</th></tr></thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} data-testid="order-row" data-ref={o.reference}>
                  <td className="nowrap"><strong>{o.reference}</strong><br /><span className="tag">{new Date(o.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}{o.sample && ", sample"}</span></td>
                  <td>{o.customerName}<br /><span className="tag">{o.customerEmail}</span></td>
                  <td>{o.items.map((i) => <div key={i.name}>{i.name} × {i.quantity}</div>)}</td>
                  <td className="num">{formatCents(o.subtotalCents)}</td>
                  <td><span className="pill" data-s={o.status}>{STATUS_LABEL[o.status]}</span></td>
                  <td><OrderActions id={o.id} reference={o.reference} status={o.status} next={o.next} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p>No {status ? STATUS_LABEL[status].toLowerCase() : "demo"} orders.</p>}
      </section>
    </>
  );
}
