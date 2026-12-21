import Image from "next/image";
import Link from "next/link";
import { listProducts } from "@/lib/catalog";
import { requireAdmin } from "@/lib/http";
import { formatCents } from "@/lib/money";
import { categoryName, LOW_STOCK } from "@/lib/types";

export default async function Products() {
  await requireAdmin();
  const all = await listProducts(true);
  return (
    <>
      <div className="ad-top"><h1>Products</h1><Link className="btn" href="/admin/products/new">New product</Link></div>
      <section className="panel table-wrap">
        <table>
          <thead><tr><th scope="col"><span className="sr">Image</span></th><th scope="col">Product</th><th scope="col">Category</th><th scope="col" className="num">Price</th><th scope="col" className="num">Stock</th><th scope="col">In store</th></tr></thead>
          <tbody>
            {all.map((p) => (
              <tr key={p.id}>
                <td><Image src={p.imagePath} alt="" width={48} height={60} /></td>
                <td><Link className="text-link" href={`/admin/products/${p.id}`}>{p.name}</Link></td>
                <td>{categoryName(p.category)}</td>
                <td className="num">{formatCents(p.priceCents)}</td>
                <td className="num">{p.stock <= LOW_STOCK ? <span className="warn">{p.stock === 0 ? "Sold out" : `${p.stock}, low`}</span> : p.stock}</td>
                <td>{p.active ? "Visible" : "Hidden"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
