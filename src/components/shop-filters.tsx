"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { CATEGORIES } from "@/lib/types";

type Props = { q: string; category: string; min: string; max: string; inStock: boolean; sort: string; priceError: string; count: number };

type Filters = { q: string; category: string; min: string; max: string; stock: string; sort: string };
const EMPTY: Filters = { q: "", category: "", min: "", max: "", stock: "", sort: "" };
const toQuery = (f: Filters) => new URLSearchParams(Object.entries(f).filter(([, v]) => v.trim() !== "")).toString();

/**
 * Filters live in the URL, so a filtered list can be shared, refreshed and reached with Back.
 * Controls answer at once from `draft`; the list follows when the server does. Every change builds on
 * the latest draft, so two quick changes are never lost. Works as a plain form without scripts.
 */
export function ShopFilters(p: Props) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const { q, category, min, max } = p;
  const stock = p.inStock ? "in" : "";
  const sort = p.sort === "featured" ? "" : p.sort;
  const [draft, setDraft] = useState<Filters>({ q, category, min, max, stock, sort });
  const latest = useRef(draft);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Query on its way to the server, or null when the page and the controls agree. */
  const sent = useRef<string | null>(null);

  useEffect(() => {
    const page: Filters = { q, category, min, max, stock, sort };
    if (sent.current === toQuery(page)) sent.current = null;
    // Nothing on its way: the page changed through Back, Forward or a link, so follow it.
    else if (sent.current === null && timer.current === undefined) { latest.current = page; setDraft(page); }
  }, [q, category, min, max, stock, sort]);
  useEffect(() => () => clearTimeout(timer.current), []);

  function go() {
    clearTimeout(timer.current);
    timer.current = undefined;
    const qs = toQuery(latest.current);
    if (qs === toQuery({ q, category, min, max, stock, sort }) && sent.current === null) return;
    sent.current = qs;
    start(() => router.replace(qs ? `/shop?${qs}` : "/shop", { scroll: false }));
  }
  function change(next: Partial<Filters>, wait = 0) {
    latest.current = { ...latest.current, ...next };
    setDraft(latest.current);
    clearTimeout(timer.current);
    if (wait) timer.current = setTimeout(go, wait);
    else go();
  }
  const any = toQuery(draft) !== "";
  return (
    <form action="/shop" className="filters" role="search" aria-label="Filter products" onSubmit={(e) => { e.preventDefault(); go(); }}>
      <div className="filter-cats" role="group" aria-label="Category">
        {[{ id: "", short: "Everything", name: "Everything" }, ...CATEGORIES].map((c) => (
          <button key={c.id} type="button" aria-pressed={draft.category === c.id} aria-label={c.name} onClick={() => change({ category: c.id })}>{c.short}</button>
        ))}
      </div>
      <div className="filter-row">
        <div className="f-search"><label htmlFor="f-q">Search</label><input id="f-q" name="q" type="search" value={draft.q} maxLength={100} placeholder="Ceramic, linen, pen" onChange={(e) => change({ q: e.target.value }, 350)} /></div>
        <div className="f-price" role="group" aria-label="Price in US dollars">
          <div><label htmlFor="f-min">From $</label><input id="f-min" name="min" inputMode="decimal" value={draft.min} maxLength={9} aria-describedby="f-err" onChange={(e) => change({ min: e.target.value }, 350)} /></div>
          <div><label htmlFor="f-max">To $</label><input id="f-max" name="max" inputMode="decimal" value={draft.max} maxLength={9} aria-describedby="f-err" onChange={(e) => change({ max: e.target.value }, 350)} /></div>
        </div>
        <div className="f-sort">
          <label htmlFor="f-sort">Sort by</label>
          <select id="f-sort" name="sort" value={draft.sort} onChange={(e) => change({ sort: e.target.value })}>
            <option value="">Featured</option>
            <option value="price-asc">Price, low to high</option>
            <option value="price-desc">Price, high to low</option>
            <option value="name">Name</option>
          </select>
        </div>
        <label className="f-stock"><input type="checkbox" name="stock" value="in" checked={draft.stock === "in"} onChange={(e) => change({ stock: e.target.checked ? "in" : "" })} /> In stock only</label>
      </div>
      <div className="filter-foot">
        <p aria-live="polite" data-testid="result-count" data-pending={pending}>{p.count} {p.count === 1 ? "piece" : "pieces"}</p>
        {any && <button type="button" className="link-btn" onClick={() => change(EMPTY)}>Clear filters</button>}
      </div>
      <p id="f-err" className="error" role="alert">{p.priceError}</p>
    </form>
  );
}
