import type { Metadata } from "next";
import Link from "next/link";
import { ProductCard } from "@/components/product-card";
import { ShopFilters } from "@/components/shop-filters";
import { searchProducts, type SortKey } from "@/lib/catalog";
import { parseDollars } from "@/lib/money";
import { CATEGORIES, categoryName, type CategoryId } from "@/lib/types";

export const metadata: Metadata = { title: "Shop" };

const SORTS: SortKey[] = ["featured", "price-asc", "price-desc", "name"];

export default async function Shop({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => { const v = sp[k]; return (Array.isArray(v) ? v[0] : v)?.slice(0, 100) ?? ""; };
  const q = one("q");
  const category = CATEGORIES.find((c) => c.id === one("category"))?.id as CategoryId | undefined;
  const sort = SORTS.find((s) => s === one("sort")) ?? "featured";
  const min = parseDollars(one("min")) ?? undefined;
  const max = parseDollars(one("max")) ?? undefined;
  const inStock = one("stock") === "in";
  const backwards = min !== undefined && max !== undefined && min > max;
  const products = backwards ? [] : await searchProducts({ q, category, minCents: min, maxCents: max, inStock, sort });
  const title = category ? categoryName(category) : q ? `Results for “${q}”` : "The collection";
  return (
    <div className="wrap shop">
      <h1>{title}</h1>
      <ShopFilters q={q} category={category ?? ""} min={one("min")} max={one("max")} inStock={inStock} sort={sort} priceError={backwards ? "The lowest price is above the highest." : (one("min") && min === undefined) || (one("max") && max === undefined) ? "Enter prices as numbers, like 25 or 40.50." : ""} count={products.length} />
      {products.length ? (
        <div className="grid">{products.map((p, i) => <ProductCard key={p.id} product={p} priority={i < 4} />)}</div>
      ) : (
        <div className="empty">
          <p className="empty-title">Nothing matches those filters.</p>
          <p>Try a broader word like “ceramic” or “linen”, or raise the price limit.</p>
          <Link className="btn" href="/shop">Clear filters</Link>
        </div>
      )}
    </div>
  );
}
