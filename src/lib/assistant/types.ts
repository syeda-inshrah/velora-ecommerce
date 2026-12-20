import type { CategoryId, Product } from "../types";

export type ProductCard = Pick<Product, "id" | "slug" | "name" | "priceCents" | "stock" | "imagePath"> & { reason: string | null };
export type CartProposal = { productId: string; slug: string; name: string; imagePath: string; quantity: number; priceCents: number; lineCents: number };

/** What the last search was about, so "anything cheaper?" works. */
export type SearchContext = { terms: string[]; category?: CategoryId; maxCents?: number; minCents?: number; gift?: boolean; shown: string[] };

export type Reply = {
  intent: string;
  text: string;
  products?: ProductCard[];
  proposal?: CartProposal;
  /** Opens a form in the chat. Its contents go straight to a normal endpoint, never through the assistant. */
  form?: "order-lookup" | "handoff";
  draft?: string;
  suggestions?: string[];
  context?: SearchContext;
};
export type ChatMode = "rules" | "groq" | "rules-fallback";
export type ChatMessage = { id: number; role: "user" | "assistant"; mode: ChatMode | null } & Omit<Reply, "intent">;
