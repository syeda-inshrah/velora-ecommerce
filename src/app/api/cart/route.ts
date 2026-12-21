import { getCart } from "@/lib/cart";
import { readSession, route } from "@/lib/http";

export const GET = route(async () => await getCart(await readSession()));
