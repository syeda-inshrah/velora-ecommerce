import Image from "next/image";
import Link from "next/link";
import { AskStrip } from "@/components/ask-strip";
import { CategoryIndex } from "@/components/category-index";
import { DayScene, type Moment } from "@/components/day-scene";
import { ProductCard } from "@/components/product-card";
import { listProducts } from "@/lib/catalog";
import { formatCents } from "@/lib/money";
import { CATEGORIES } from "@/lib/types";

const MOMENTS: { at: number; time: string; line: string; slug: string }[] = [
  { at: 0.14, time: "8 in the morning", line: "Coffee, before anyone else is up.", slug: "orrin-ceramic-mug" },
  { at: 0.38, time: "Noon", line: "One branch is enough to fill it.", slug: "sill-ceramic-vase" },
  { at: 0.6, time: "4 in the afternoon", line: "The last page of a long list.", slug: "pebble-notebook" },
  { at: 0.82, time: "After dark", line: "Cedar, dried fig and nothing else to do.", slug: "low-light-candle" },
];
/** Order and layout of the curated grid. */
const CURATED = ["sill-ceramic-vase", "passage-travel-organizer", "halden-linen-throw", "waypoint-luggage-tag", "stave-brass-pen", "clearwater-glass-bottle"];
const COVERS: Record<string, string> = { home: "halden-linen-throw", desk: "tarn-oak-desk-tray", wellness: "rest-linen-eye-pillow", travel: "waypoint-luggage-tag" };

export default async function Home() {
  const all = await listProducts();
  const find = (slug: string) => all.find((p) => p.slug === slug);
  const moments: Moment[] = [
    { at: 0, time: "", line: "" },
    ...MOMENTS.map((m) => {
      const p = find(m.slug);
      return p ? { ...m, name: p.name, price: formatCents(p.priceCents) } : { at: m.at, time: m.time, line: m.line };
    }),
  ];
  const chosen = CURATED.map(find).filter((p) => !!p);
  const picks = [...chosen, ...all.filter((p) => !chosen.includes(p))].slice(0, 6);
  return (
    <>
      <DayScene moments={moments} />
      <CategoryIndex
        items={CATEGORIES.map((c) => {
          const inside = all.filter((p) => p.category === c.id);
          return { id: c.id, name: c.name, count: inside.length, image: inside.find((p) => p.slug === COVERS[c.id])?.imagePath ?? inside[0]?.imagePath ?? `/images/products/${COVERS[c.id]}.webp` };
        })}
      />
      <section className="curated wrap" aria-labelledby="curated-title">
        <div className="curated-head">
          <h2 id="curated-title">Made to be picked up, worn in and kept</h2>
          <Link className="text-link" href="/shop">See all {all.length} pieces</Link>
        </div>
        <div className="curated-grid">
          {picks.map((p, i) => <ProductCard key={p.id} product={p} sizes={i % 5 === 0 ? "(max-width: 700px) 100vw, 50vw" : "(max-width: 700px) 50vw, 30vw"} />)}
        </div>
      </section>
      <AskStrip image={<Image src="/images/products/stave-brass-pen-detail.webp" alt="" fill sizes="(max-width: 900px) 100vw, 50vw" />} />
    </>
  );
}
