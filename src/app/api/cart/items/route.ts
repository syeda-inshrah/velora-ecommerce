import { addToCart, removeFromCart, setQuantity } from "@/lib/cart";
import { clientIp, ensureSession, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/ratelimit";
import { cartAddSchema, cartRemoveSchema, cartSetSchema } from "@/lib/schemas";

export const POST = route(async (req) => {
  await rateLimit("cart", clientIp(req), 240, 60_000);
  const b = await readJson(req, cartAddSchema);
  return addToCart(await ensureSession(), b.productId, b.quantity);
});
export const PATCH = route(async (req) => {
  const b = await readJson(req, cartSetSchema);
  return setQuantity(await ensureSession(), b.productId, b.quantity);
});
export const DELETE = route(async (req) => {
  const b = await readJson(req, cartRemoveSchema);
  return removeFromCart(await ensureSession(), b.productId);
});
