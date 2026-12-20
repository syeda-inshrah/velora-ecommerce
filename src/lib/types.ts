export const CATEGORIES = [
  { id: "home", name: "Home & Living", short: "Home" },
  { id: "desk", name: "Desk Essentials", short: "Desk" },
  { id: "wellness", name: "Wellness Accessories", short: "Wellness" },
  { id: "travel", name: "Travel", short: "Travel" },
] as const;
export type CategoryId = (typeof CATEGORIES)[number]["id"];
export const categoryName = (id: string) => CATEGORIES.find((c) => c.id === id)?.name ?? id;

export type Specs = { material: string; dimensions: string; care: string };

export type Product = {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: CategoryId;
  priceCents: number;
  stock: number;
  active: boolean;
  tags: string[];
  specs: Specs;
  imagePath: string;
};

export type CartLine = {
  productId: string;
  slug: string;
  name: string;
  imagePath: string;
  priceCents: number;
  quantity: number;
  stock: number;
  available: boolean;
  lineCents: number;
  issue: string | null;
};
export type Cart = { lines: CartLine[]; count: number; subtotalCents: number; canCheckout: boolean };

export const ORDER_STATUSES = ["placed", "processing", "shipped", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const STATUS_LABEL: Record<OrderStatus, string> = {
  placed: "Placed",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};
export const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  placed: ["processing", "cancelled"],
  processing: ["shipped", "cancelled"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

/** What a shopper may see about an order. No email, name or internal ids. */
export type OrderView = {
  reference: string;
  status: OrderStatus;
  createdAt: string;
  subtotalCents: number;
  items: { name: string; quantity: number; priceCents: number }[];
  events: { status: OrderStatus; at: string }[];
};

export const MAX_QTY = 10;
export const LOW_STOCK = 5;

export function detailImage(path: string) {
  return path.replace(/\.webp$/, "-detail.webp");
}
