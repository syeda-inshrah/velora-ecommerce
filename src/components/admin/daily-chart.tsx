"use client";

import { useState } from "react";
import { formatCents } from "@/lib/money";

type Day = { day: string; cents: number; orders: number };
const label = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const W = 720, H = 240, L = 48, B = 26, T = 12;

export function DailyChart({ data }: { data: Day[] }) {
  const [on, setOn] = useState<number | null>(null);
  const top = Math.max(...data.map((d) => d.cents), 10_000);
  const step = [2500, 5000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000].find((s) => top / s <= 4) ?? Math.ceil(top / 4);
  const max = Math.ceil(top / step) * step;
  const slot = (W - L) / data.length;
  const y = (c: number) => T + (H - T - B) * (1 - c / max);
  const bw = Math.min(24, slot - 8);
  const cur = on === null ? null : data[on]!;
  return (
    <div className="chart" onPointerLeave={() => setOn(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label="Bar chart of demo order totals for the last 14 days. The same numbers are in the table below.">
        {Array.from({ length: max / step + 1 }, (_, i) => i * step).map((v) => (
          <g key={v} aria-hidden><line x1={L} x2={W} y1={y(v)} y2={y(v)} stroke="#e4dccd" /><text x={L - 8} y={y(v) + 4} textAnchor="end">{formatCents(v)}</text></g>
        ))}
        {data.map((d, i) => {
          const x = L + i * slot + (slot - bw) / 2;
          const h = y(0) - y(d.cents);
          const r = Math.min(4, h);
          return (
            <g key={d.day} tabIndex={0} role="img" aria-label={`${label(d.day)}: ${formatCents(d.cents)}, ${d.orders} orders`} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)}>
              <rect className="hit" x={L + i * slot} y={T} width={slot} height={H - T - B} fill="transparent" />
              {h > 0 && <path className="bar" d={`M${x} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} />}
              {(data.length - 1 - i) % 3 === 0 && <text x={L + (i + 0.5) * slot} y={H - 6} textAnchor="middle" aria-hidden>{label(d.day)}</text>}
            </g>
          );
        })}
      </svg>
      {cur && <div className="chart-tip" style={{ left: `${Math.min(90, Math.max(12, ((L + (on! + 0.5) * slot) / W) * 100))}%`, top: `${(y(cur.cents) / H) * 100 - 3}%` }}><strong>{formatCents(cur.cents)}</strong>{label(cur.day)}, {cur.orders} {cur.orders === 1 ? "order" : "orders"}</div>}
      <details><summary>Show as a table</summary>
        <div className="table-wrap"><table><thead><tr><th scope="col">Day (UTC)</th><th scope="col" className="num">Orders</th><th scope="col" className="num">Demo total</th></tr></thead><tbody>{data.map((d) => <tr key={d.day}><td>{label(d.day)}</td><td className="num">{d.orders}</td><td className="num">{formatCents(d.cents)}</td></tr>)}</tbody></table></div>
      </details>
    </div>
  );
}
