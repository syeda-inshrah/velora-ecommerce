import type { Metadata } from "next";
import { CheckoutForm } from "@/components/checkout-form";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Demo checkout" };
export default function Page() {
  return <CheckoutForm enabled={env().demoMode} />;
}
