"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { api, messageOf } from "../api";

const LINKS = [["/admin", "Overview"], ["/admin/orders", "Orders"], ["/admin/products", "Products"], ["/admin/assistant", "Assistant"], ["/admin/outbox", "Emails"], ["/", "View store"]] as const;

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Admin">
      <ul>{LINKS.map(([href, name]) => <li key={href}><Link href={href} aria-current={(href === "/admin" ? path === href : href !== "/" && path.startsWith(href)) ? "page" : undefined}>{name}</Link></li>)}</ul>
    </nav>
  );
}

export function SignOut() {
  const router = useRouter();
  const [error, setError] = useState("");
  return (
    <>
      <button type="button" className="link-btn" onClick={async () => { try { await api("/api/admin/session", "DELETE"); router.replace("/admin/login"); router.refresh(); } catch (e) { setError(messageOf(e)); } }}>Sign out</button>
      {error && <span role="alert">{error}</span>}
    </>
  );
}
