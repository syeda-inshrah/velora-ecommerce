import { notFound } from "next/navigation";
import { ProductForm } from "@/components/admin/product-form";
import { getProductById } from "@/lib/catalog";
import { requireAdmin } from "@/lib/http";
import { APPROVED_IMAGES } from "@/lib/seed";

export default async function Edit({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const p = id === "new" ? null : await getProductById(id);
  if (id !== "new" && !p) notFound();
  return <><div className="ad-top"><h1>{p ? p.name : "New product"}</h1></div><section className="panel"><ProductForm key={p ? `${p.id}-${p.stock}` : "new"} product={p} images={APPROVED_IMAGES} /></section></>;
}
