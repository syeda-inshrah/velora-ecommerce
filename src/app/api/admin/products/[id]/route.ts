import { updateProduct } from "@/lib/admin";
import { adminRoute, readJson } from "@/lib/http";
import { productPatchSchema } from "@/lib/schemas";

export const PUT = adminRoute(async (req, admin, { id }) => {
  const { expectedStock, ...input } = await readJson(req, productPatchSchema);
  await updateProduct(id!, input, expectedStock, admin.email);
});
