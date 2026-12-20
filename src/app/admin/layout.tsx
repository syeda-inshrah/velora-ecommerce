import type { Metadata } from "next";
import "./admin.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
