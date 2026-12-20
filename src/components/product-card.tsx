"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, ViewTransition } from "react";
import { formatCents } from "@/lib/money";
import { detailImage, LOW_STOCK, type Product } from "@/lib/types";
import { messageOf } from "./api";
import { useStore } from "./store";

/** Image morphs into the product page. Hover or focus shows the second view. */
export function ProductCard({ product: p, sizes = "(max-width: 700px) 50vw, 25vw", priority = false }: { product: Product; sizes?: string; priority?: boolean }) {
  const { add, open } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function quickAdd() {
    setBusy(true); setError("");
    try { await add(p.id, 1); open("cart"); } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }
  const note = p.stock === 0 ? "Sold out" : p.stock <= LOW_STOCK ? `${p.stock} left` : "";
  return (
    <article className="card" data-testid="product-card" data-slug={p.slug}>
      <div className="card-media">
        <ViewTransition name={`product-${p.slug}`} share="morph" default="none">
          <div className="card-frame">
            <Image src={p.imagePath} alt="" fill sizes={sizes} priority={priority} />
            <Image className="card-alt" src={detailImage(p.imagePath)} alt="" fill sizes={sizes} loading="lazy" />
          </div>
        </ViewTransition>
        {p.stock > 0 && (
          <button type="button" className="card-add" onClick={quickAdd} disabled={busy} aria-label={`Add ${p.name} to cart`}><span aria-hidden>{busy ? "…" : "Add"}</span></button>
        )}
      </div>
      <div className="card-text">
        <h3><Link href={`/products/${p.slug}`}>{p.name}</Link></h3>
        <p><span>{formatCents(p.priceCents)}</span>{note && <span className="stock-note">{note}</span>}</p>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </article>
  );
}
