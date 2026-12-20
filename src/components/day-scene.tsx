"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

export type Moment = { at: number; time: string; line: string; slug?: string; name?: string; price?: string };

/** Frame files are numbered 00..n-1. Wide and tall screens have their own renders. */
const SETS = { wide: { prefix: "l", count: 14 }, tall: { prefix: "p", count: 6 } };
const url = (prefix: string, i: number) => `/images/day/${prefix}-${String(i).padStart(2, "0")}.webp`;

/**
 * One table over one day. Scrolling moves the sun: every frame is a separate render of the same
 * table, drawn to a canvas. The first frame is a normal image, so the page is complete before any
 * script runs, and it stays that way for anyone who prefers reduced motion.
 */
export function DayScene({ moments }: { moments: Moment[] }) {
  const root = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const el = root.current;
    const cv = canvas.current;
    const ctx = cv?.getContext("2d");
    if (!el || !cv || !ctx || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.dataset.live = "true";
    const tall = matchMedia("(max-aspect-ratio: 1/1)");
    let stop = false;
    let frames: (HTMLImageElement | undefined)[] = [];
    let raf = 0;
    let drawn = "";
    let generation = 0;

    const progress = () => {
      const r = el.getBoundingClientRect();
      const range = r.height - innerHeight;
      return range > 0 ? Math.min(1, Math.max(0, -r.top / range)) : 0;
    };
    const nearest = (i: number) => {
      for (let d = 0; d < frames.length; d++) for (const k of [i - d, i + d]) if (frames[k]) return k;
      return -1;
    };
    const draw = () => {
      raf = 0;
      const p = progress();
      setActive(Math.max(0, moments.findLastIndex((m) => p >= m.at)));
      el.dataset.night = String(p > 0.8);
      // The header turns solid ivory while the last view scrolls away, so its text must go dark first.
      el.dataset.over = String(p > 0.8 && el.getBoundingClientRect().bottom > innerHeight * 0.92);
      const pos = p * (frames.length - 1);
      const a = nearest(Math.floor(pos));
      const b = nearest(Math.ceil(pos));
      if (a < 0 || b < 0) return;
      const mix = a === b ? 0 : Math.round((pos - Math.floor(pos)) * 20) / 20;
      const id = `${generation}/${a}/${b}/${mix}/${cv.width}x${cv.height}`;
      if (id === drawn) return;
      drawn = id;
      const paint = (img: HTMLImageElement, alpha: number) => {
        const s = Math.max(cv.width / img.naturalWidth, cv.height / img.naturalHeight);
        const w = img.naturalWidth * s;
        const h = img.naturalHeight * s;
        ctx.globalAlpha = alpha;
        ctx.drawImage(img, (cv.width - w) / 2, cv.height - h, w, h);
      };
      paint(frames[a]!, 1);
      if (mix) paint(frames[b]!, mix);
      ctx.globalAlpha = 1;
    };
    const request = () => { raf ||= requestAnimationFrame(draw); };
    const size = () => {
      const dpr = Math.min(devicePixelRatio, 1.5);
      cv.width = Math.round(cv.clientWidth * dpr);
      cv.height = Math.round(cv.clientHeight * dpr);
      request();
    };
    const load = async () => {
      const mine = ++generation;
      const { prefix, count } = tall.matches ? SETS.tall : SETS.wide;
      frames = Array.from({ length: count });
      // Coarse frames first, so an early scroll already follows the light.
      const order = [...new Set([8, 4, 2, 1].flatMap((s) => Array.from({ length: count }, (_, i) => i).filter((i) => i % s === 0 || i === count - 1)))];
      const worker = async () => {
        for (let i = order.shift(); i !== undefined && !stop && mine === generation; i = order.shift()) {
          const img = new Image();
          img.src = url(prefix, i);
          try { await img.decode(); } catch { continue; }
          if (mine !== generation) return;
          frames[i] = img;
          request();
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
    };
    const begin = () => void load();
    const ro = new ResizeObserver(size);
    ro.observe(cv);
    addEventListener("scroll", request, { passive: true });
    tall.addEventListener("change", begin);
    if (document.readyState === "complete") begin();
    else addEventListener("load", begin, { once: true });
    return () => {
      stop = true;
      generation++;
      cancelAnimationFrame(raf);
      ro.disconnect();
      removeEventListener("scroll", request);
      removeEventListener("load", begin);
      tall.removeEventListener("change", begin);
    };
  }, [moments]);

  return (
    <section className="day" ref={root} aria-labelledby="hero-title">
      <div className="day-stage">
        <picture>
          <source media="(max-aspect-ratio: 1/1)" srcSet={url("p", 0)} />
          <img src={url("l", 0)} alt="An oak table in morning window light with a linen throw, notebook, mug, vase, candle and glass bottle" fetchPriority="high" />
        </picture>
        <canvas ref={canvas} aria-hidden />
        <div className="day-copy wrap">
          <div className="day-hero" data-on={active === 0}>
            <h1 id="hero-title">Things for the whole day</h1>
            <p>Home, desk and travel pieces in clay, linen, oak and brass.</p>
            <Link className="btn" href="/shop">Shop collection</Link>
          </div>
          <ol className="day-moments">
            {moments.map((m, i) =>
              i === 0 ? null : (
                <li key={m.time} data-on={active === i}>
                  <time>{m.time}</time>
                  <p>{m.line}</p>
                  {m.slug && <Link href={`/products/${m.slug}`} tabIndex={active === i ? 0 : -1}>{m.name}, {m.price}</Link>}
                </li>
              ),
            )}
          </ol>
        </div>
      </div>
    </section>
  );
}
