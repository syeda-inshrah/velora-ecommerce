import { getProductBySlug, recommend, searchProducts } from "../catalog";
import { checkAddable, currentQuantity } from "../cart";
import type { CategoryId, Product } from "../types";
import { POLICIES, type PolicyTopic } from "./policies";
import type { CartProposal, ProductCard } from "./types";

/** Server-side tools. Both the rules engine and the optional model act only through these. */
export const MAX_CARDS = 3;

export const card = (p: Product, reason: string | null = null): ProductCard => ({ id: p.id, slug: p.slug, name: p.name, priceCents: p.priceCents, stock: p.stock, imagePath: p.imagePath, reason });

export async function search_products(a: { query: string; category?: CategoryId; max_price_cents?: number; in_stock?: boolean }): Promise<Product[]> {
  return (await searchProducts({ q: a.query.slice(0, 120), category: a.category, maxCents: a.max_price_cents, inStock: a.in_stock ?? true })).slice(0, 5);
}

export const get_product = (slug: string) => getProductBySlug(slug);
export const get_store_policy = (topic: PolicyTopic) => POLICIES[topic];

export async function recommend_products(sessionId: string | null, a: { max_price_cents?: number; category?: CategoryId; gift?: boolean }): Promise<ProductCard[]> {
  return (await recommend(sessionId, { maxCents: a.max_price_cents, category: a.category, giftOnly: a.gift, limit: MAX_CARDS })).map((r) => card(r.product, r.reason));
}

/** Validates against live stock and the current cart, but changes nothing. The shopper confirms in the UI. */
export async function propose_cart_change(sessionId: string | null, product: Product, quantity: number): Promise<CartProposal> {
  await checkAddable(product.id, (await currentQuantity(sessionId, product.id)) + quantity);
  return { productId: product.id, slug: product.slug, name: product.name, imagePath: product.imagePath, quantity, priceCents: product.priceCents, lineCents: product.priceCents * quantity };
}
