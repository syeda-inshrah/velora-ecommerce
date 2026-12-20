export type PolicyTopic = "delivery" | "returns" | "payment" | "privacy" | "care" | "about" | "contact";

/** The only policy facts the assistant may state. Fictional, and shown on /help as well. */
export const POLICIES: Record<PolicyTopic, { title: string; text: string }> = {
  delivery: { title: "Delivery", text: "The sample policy is 3 to 5 business days, with delivery included in the price. Velora is a demo store, so nothing is actually shipped." },
  returns: { title: "Returns", text: "The sample policy is 30 days to return an unused item. No payment is taken in this demo, so there is nothing to refund." },
  payment: { title: "Payment", text: "Checkout is a demo. It never asks for a card, and no payment is collected." },
  privacy: { title: "Your details", text: "A demo order stores the name and email you enter, so use made-up ones. Chat messages are saved with emails, phone numbers, long numbers and order references removed. An admin can clear everything." },
  care: { title: "Product care", text: "Care instructions are on every product page. Ask me about a product by name and I can read them to you." },
  about: { title: "About Velora", text: "Velora is a fictional home and travel essentials store, made by Axonvia to demonstrate a small shop with a working assistant. The products are not real." },
  contact: { title: "Reaching a person", text: "You can leave a note in this chat. In the demo it is saved for the store admin to read, and nobody replies by email." },
};

export function policyTopic(text: string): PolicyTopic | null {
  const t = text.toLowerCase();
  if (/\b(return|returns|refund|refunds|exchange|send (it )?back|money back)\b/.test(t)) return "returns";
  if (/\b(deliver\w*|shipping|ship|postage|dispatch|arrive|how long)\b/.test(t)) return "delivery";
  if (/\b(pay|payment|payments|card|credit|paypal|checkout|discount|coupon|promo)\b/.test(t)) return "payment";
  if (/\b(privacy|my data|personal data|store my|gdpr|my details)\b/.test(t)) return "privacy";
  if (/\b(who are you|what is velora|about velora|are you (real|human|a bot|an? ai)|is this real|axonvia)\b/.test(t)) return "about";
  return null;
}
