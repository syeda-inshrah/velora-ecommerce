import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ViewTransition } from "react";
import { BuyBox } from "@/components/buy-box";
import { ProductCard } from "@/components/product-card";
import { POLICIES } from "@/lib/assistant/policies";
import { getProductBySlug, goesWith } from "@/lib/catalog";
import { formatCents } from "@/lib/money";
import { categoryName, detailImage, LOW_STOCK } from "@/lib/types";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await getProductBySlug((await params).slug);
  return p ? { title: p.name, description: p.description } : { title: "Product not found" };
}

export default async function ProductPage({ params }: Props) {
  const p = await getProductBySlug((await params).slug);
  if (!p) notFound();
  const stock = p.stock === 0 ? "Sold out" : p.stock <= LOW_STOCK ? `In stock, ${p.stock} left` : "In stock";
  return (
    <>
      <article className="pdp">
        <div className="pdp-media">
          <ViewTransition name={`product-${p.slug}`} share="morph" default="none">
            <div className="pdp-img"><Image src={p.imagePath} alt={p.name} fill priority sizes="(max-width: 900px) 100vw, 55vw" /></div>
          </ViewTransition>
          <div className="pdp-img pdp-detail"><Image src={detailImage(p.imagePath)} alt={`${p.name}, close view`} fill sizes="(max-width: 900px) 100vw, 55vw" /></div>
        </div>
        <div className="pdp-info">
          <div className="pdp-sticky">
            <Link className="text-link" href={`/shop?category=${p.category}`}>{categoryName(p.category)}</Link>
            <h1>{p.name}</h1>
            <p className="pdp-price">{formatCents(p.priceCents)} <span data-out={p.stock === 0}>{stock}</span></p>
            <p className="pdp-desc">{p.description}</p>
            <BuyBox id={p.id} name={p.name} stock={p.stock} />
            <dl className="specs">
              <div><dt>Material</dt><dd>{p.specs.material}</dd></div>
              <div><dt>Dimensions</dt><dd>{p.specs.dimensions}</dd></div>
              <div><dt>Care</dt><dd>{p.specs.care}</dd></div>
              <div><dt>Delivery</dt><dd>{POLICIES.delivery.text}</dd></div>
              <div><dt>Returns</dt><dd>{POLICIES.returns.text}</dd></div>
            </dl>
          </div>
        </div>
      </article>
      <section className="wrap pairs" aria-labelledby="pairs-title">
        <h2 id="pairs-title">Goes with</h2>
        <div className="grid three">{(await goesWith(p)).map((q) => <ProductCard key={q.id} product={q} sizes="(max-width: 700px) 50vw, 30vw" />)}</div>
      </section>
    </>
  );
}
