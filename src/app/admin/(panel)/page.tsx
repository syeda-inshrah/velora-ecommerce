import Link from "next/link";
import { DailyChart } from "@/components/admin/daily-chart";
import { ResetDemo } from "@/components/admin/reset-demo";
import { dashboard, recentActivity } from "@/lib/admin";
import { requireAdmin } from "@/lib/http";
import { formatCents } from "@/lib/money";
import { adminOrders } from "@/lib/orders";
import { STATUS_LABEL } from "@/lib/types";

const ACTIONS: Record<string, string> = {
  "order.placed": "Demo order placed", "order.status": "Order status changed", "product.created": "Product created", "product.updated": "Product updated",
  "handoff.created": "Note left for a person", "handoff.state": "Note updated", "assistant.fallback": "Assistant used its rules after an AI failure", "demo.reset": "Demo data reset",
};

export default async function Overview() {
  await requireAdmin();
  const [d, orders, activity] = await Promise.all([dashboard(), adminOrders(undefined, 5), recentActivity()]);
  return (
    <>
      <div className="ad-top"><div><h1>Overview</h1><p className="ad-note">Demo data. {d.sampleOrders} of {d.orders} orders are seeded samples. No money has changed hands.</p></div></div>
      <dl className="figures">
        <div><dt>Demo order total, without cancelled</dt><dd data-testid="demo-total">{formatCents(d.totalCents)}</dd></div>
        <div><dt>Orders</dt><dd data-testid="order-count">{d.orders}</dd></div>
        <div><dt>To fulfil</dt><dd>{d.open}</dd></div>
        <div><dt>New notes</dt><dd>{d.newHandoffs}</dd></div>
      </dl>
      <div className="ad-cols">
        <div>
          <section className="panel"><h2>Demo order total by day</h2><DailyChart data={d.series} /></section>
          <section className="panel">
            <div className="ad-top" style={{ marginBottom: ".6rem" }}><h2>Recent orders</h2><Link className="text-link" href="/admin/orders">All orders</Link></div>
            <div className="table-wrap"><table>
              <thead><tr><th scope="col">Reference</th><th scope="col">Status</th><th scope="col" className="num">Total</th></tr></thead>
              <tbody>{orders.map((o) => <tr key={o.id}><td className="nowrap">{o.reference}{o.sample && <span className="tag"> Sample</span>}</td><td><span className="pill" data-s={o.status}>{STATUS_LABEL[o.status]}</span></td><td className="num">{formatCents(o.subtotalCents)}</td></tr>)}</tbody>
            </table></div>
          </section>
        </div>
        <div>
          <section className="panel"><h2>Stock to watch</h2>
            {d.lowStock.length ? <table><tbody>{d.lowStock.map((p) => <tr key={p.id}><td><Link className="text-link" href={`/admin/products/${p.id}`}>{p.name}</Link></td><td className="num nowrap">{p.stock === 0 ? <span className="warn">Sold out</span> : `${p.stock} left`}</td></tr>)}</tbody></table> : <p>Every product has more than 5 in stock.</p>}
          </section>
          <section className="panel"><h2>Recent activity</h2>
            {activity.length ? <table><tbody>{activity.map((a) => <tr key={a.id}><td>{ACTIONS[a.action] ?? a.action}</td><td className="num nowrap">{new Date(a.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" })}</td></tr>)}</tbody></table> : <p>Nothing yet. Place a demo order to see it here.</p>}
          </section>
          <section className="panel"><h2>Reset demo</h2><ResetDemo /></section>
        </div>
      </div>
    </>
  );
}
