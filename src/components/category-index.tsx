"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";

type Item = { id: string; name: string; image: string; count: number };

/** Category names set large. Pointing at one, or tabbing to it, changes the picture beside the list. */
export function CategoryIndex({ items }: { items: Item[] }) {
  const [on, setOn] = useState(0);
  return (
    <section className="index wrap" aria-labelledby="index-title">
      <h2 id="index-title" className="sr">Categories</h2>
      <ul className="index-list">
        {items.map((c, i) => (
          <li key={c.id}>
            <Link href={`/shop?category=${c.id}`} data-on={on === i} onPointerEnter={() => setOn(i)} onFocus={() => setOn(i)}>
              <span className="index-thumb" aria-hidden><Image src={c.image} alt="" width={120} height={150} /></span>
              <span className="index-name">{c.name}</span>
              <span className="index-count">{c.count} pieces</span>
            </Link>
          </li>
        ))}
      </ul>
      <div className="index-media" aria-hidden>
        {items.map((c, i) => <Image key={c.id} src={c.image} alt="" fill sizes="(max-width: 900px) 1px, 36vw" data-on={on === i} />)}
      </div>
    </section>
  );
}
