import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminNav, SignOut } from "@/components/admin/nav";
import { currentAdmin } from "@/lib/http";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const admin = await currentAdmin();
  if (!admin) redirect("/admin/login");
  return (
    <div className="ad">
      <header className="ad-nav">
        <Link href="/admin" className="wordmark">Velora</Link>
        <AdminNav />
        <div className="ad-user"><span>{admin.email}</span> <SignOut /></div>
      </header>
      <main className="ad-main">{children}</main>
    </div>
  );
}
