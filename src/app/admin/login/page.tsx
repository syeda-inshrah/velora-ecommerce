import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/login-form";
import { currentAdmin } from "@/lib/http";

export default async function Login() {
  if (await currentAdmin()) redirect("/admin");
  return (
    <main className="login">
      <div className="login-img"><Image src="/images/products/tarn-oak-desk-tray-detail.webp" alt="" fill priority sizes="50vw" /></div>
      <div className="login-body">
        <h1>Store admin</h1>
        <LoginForm />
        <Link className="text-link" href="/">Back to the store</Link>
      </div>
    </main>
  );
}
