"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CATEGORIES, type Product } from "@/lib/types";
import { api, ApiError, messageOf } from "../api";
import { Field } from "../field";

const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export function ProductForm({ product: p, images }: { product: Product | null; images: string[] }) {
  const router = useRouter();
  const [v, setV] = useState({
    name: p?.name ?? "", slug: p?.slug ?? "", description: p?.description ?? "", category: p?.category ?? "home", price: p ? `${Math.trunc(p.priceCents / 100)}.${String(p.priceCents % 100).padStart(2, "0")}` : "",
    stock: String(p?.stock ?? 0), active: p?.active ?? true, tags: p?.tags.join(", ") ?? "", material: p?.specs.material ?? "", dimensions: p?.specs.dimensions ?? "", care: p?.specs.care ?? "", imagePath: p?.imagePath ?? images[0]!,
  });
  const [slugEdited, setSlugEdited] = useState(!!p);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const bind = (k: "name" | "slug" | "price" | "stock" | "tags" | "material" | "dimensions" | "care") => ({
    name: k, value: v[k], error: fields[k] ?? (k === "tags" ? Object.entries(fields).find(([f]) => f.startsWith("tags"))?.[1] : undefined),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const x = e.target.value;
      if (k === "slug") setSlugEdited(true);
      setV((s) => ({ ...s, [k]: x, ...(k === "name" && !slugEdited ? { slug: slugify(x) } : {}) }));
    },
  });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setFields({}); setMessage(null);
    const body = { ...v, stock: /^\d+$/.test(v.stock.trim()) ? Number(v.stock) : null, tags: v.tags.split(",").map((t) => t.trim()).filter(Boolean) };
    try {
      if (p) {
        await api(`/api/admin/products/${p.id}`, "PUT", { ...body, expectedStock: p.stock });
        setMessage({ ok: true, text: "Product saved." });
        router.refresh();
      } else {
        await api("/api/admin/products", "POST", body);
        router.push("/admin/products");
        router.refresh();
      }
    } catch (x) {
      if (x instanceof ApiError) setFields(x.fields);
      setMessage({ ok: false, text: messageOf(x) });
    } finally { setBusy(false); }
  }
  return (
    <form className="ad-form" onSubmit={submit} noValidate>
      <Field label="Name" {...bind("name")} />
      <Field label="Web address" hint="/products/…" {...bind("slug")} />
      <div className="field full"><label htmlFor="pf-d">Description</label><textarea id="pf-d" rows={4} value={v.description} aria-invalid={!!fields.description} onChange={(e) => setV((s) => ({ ...s, description: e.target.value }))} />{fields.description && <small className="error">{fields.description}</small>}</div>
      <div className="field"><label htmlFor="pf-c">Category</label><select id="pf-c" value={v.category} onChange={(e) => setV((s) => ({ ...s, category: e.target.value as Product["category"] }))}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
      <Field label="Tags" hint="Separate with commas. Used by search." {...bind("tags")} />
      <Field label="Price in US dollars" inputMode="decimal" {...bind("price")} />
      <Field label="Stock" inputMode="numeric" {...bind("stock")} />
      <Field label="Material" {...bind("material")} />
      <Field label="Dimensions" {...bind("dimensions")} />
      <div className="full"><Field label="Care" {...bind("care")} /></div>
      <fieldset className="pick full"><legend>Image</legend>
        {images.map((src) => <label key={src}><input type="radio" name="image" checked={v.imagePath === src} aria-label={src.split("/").pop()!.replace(".webp", "").replaceAll("-", " ")} onChange={() => setV((s) => ({ ...s, imagePath: src }))} /><Image src={src} alt="" width={80} height={100} /></label>)}
      </fieldset>
      <label className="check full"><input type="checkbox" checked={v.active} onChange={(e) => setV((s) => ({ ...s, active: e.target.checked }))} /> Visible in the store</label>
      <div className="row full"><button className="btn" disabled={busy}>{busy ? "Saving…" : p ? "Save product" : "Create product"}</button><Link className="text-link" href="/admin/products">All products</Link></div>
      <p className={`full ${message && !message.ok ? "error" : ""}`} role={message && !message.ok ? "alert" : "status"}>{message?.text}</p>
    </form>
  );
}
