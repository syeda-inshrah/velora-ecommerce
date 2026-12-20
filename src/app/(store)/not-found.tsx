import Link from "next/link";

export default function NotFound() {
  return <div className="wrap page empty"><h1>This page isn&apos;t here</h1><p>The product may have been removed, or the address has a typo.</p><Link className="btn" href="/shop">Shop collection</Link></div>;
}
