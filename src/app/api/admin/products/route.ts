import { createProduct } from "@/lib/admin";
import { adminRoute, readJson } from "@/lib/http";
import { productSchema } from "@/lib/schemas";

export const POST = adminRoute(async (req, admin) => ({ id: await createProduct(await readJson(req, productSchema), admin.email) }));
