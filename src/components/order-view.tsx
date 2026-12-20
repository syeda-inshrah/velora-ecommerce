import { formatCents } from "@/lib/money";
import { STATUS_LABEL, type OrderStatus, type OrderView } from "@/lib/types";

const STEPS: OrderStatus[] = ["placed", "processing", "shipped", "delivered"];
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });

export function OrderDetails({ order }: { order: OrderView }) {
  const cancelled = order.status === "cancelled";
  const at = STEPS.indexOf(order.status);
  const steps = cancelled ? order.events.map((e) => e.status) : STEPS;
  return (
    <section className="order" aria-label={`Order ${order.reference}`}>
      <div className="order-head">
        <p className="order-status" data-testid="order-status">{STATUS_LABEL[order.status]}</p>
        <p>Reference <strong data-testid="order-ref">{order.reference}</strong></p>
      </div>
      <ol className="steps">
        {steps.map((s, i) => {
          const ev = order.events.find((e) => e.status === s);
          return (
            <li key={s} data-done={cancelled || i <= at} aria-current={s === order.status ? "step" : undefined}>
              <span>{STATUS_LABEL[s]}</span>
              <small>{ev ? <time dateTime={ev.at}>{when(ev.at)}</time> : "Not yet"}</small>
            </li>
          );
        })}
      </ol>
      <ul className="order-items">
        {order.items.map((i) => <li key={i.name}><span>{i.name} × {i.quantity}</span><span>{formatCents(i.priceCents * i.quantity)}</span></li>)}
        <li className="grand"><span>Demo total</span><span>{formatCents(order.subtotalCents)}</span></li>
      </ul>
    </section>
  );
}
