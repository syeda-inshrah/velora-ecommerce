import type { Metadata } from "next";
import { OrderLookup } from "@/components/order-lookup";

export const metadata: Metadata = { title: "Track a demo order" };
export default function Page() {
  return (
    <div className="wrap page narrow">
      <h1>Track a demo order</h1>
      <p className="lead">Enter the reference from your confirmation and the email you used.</p>
      <OrderLookup />
    </div>
  );
}
