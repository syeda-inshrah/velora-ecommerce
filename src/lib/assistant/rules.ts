import { getCart } from "../cart";
import { listProducts, recommend, score, stem, terms } from "../catalog";
import { AppError } from "../errors";
import { formatCents } from "../money";
import { CATEGORIES, LOW_STOCK, type CategoryId, type Product } from "../types";
import { policyTopic } from "./policies";
import { card, get_store_policy, MAX_CARDS, propose_cart_change } from "./tools";
import type { Reply, SearchContext } from "./types";

export const STARTERS = ["Find a gift under $60", "What is your delivery policy?", "Where is my demo order?"];

const NUMBER_WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const AMOUNT = String.raw`\$?\s*(\d{1,5})(?:\.(\d{1,2}))?`;

export function parseBudget(text: string): { min?: number; max?: number } {
  const t = text.toLowerCase().replace(/(\d),(\d{3})/g, "$1$2");
  const cents = (a?: string, b?: string) => Number(a) * 100 + Number((b ?? "").padEnd(2, "0") || 0);
  const between = new RegExp(`(?:between|from)\\s*${AMOUNT}\\s*(?:and|to|-)\\s*${AMOUNT}`).exec(t);
  if (between) return { min: cents(between[1], between[2]), max: cents(between[3], between[4]) };
  const max = new RegExp(`(?:under|below|less than|up to|within|max(?:imum)?(?: of)?|at most|cheaper than|no more than|budget (?:is|of)|<)\\s*${AMOUNT}`).exec(t);
  if (max) return { max: cents(max[1], max[2]) };
  const min = new RegExp(`(?:over|above|more than|at least|>)\\s*${AMOUNT}`).exec(t);
  if (min) return { min: cents(min[1], min[2]) };
  const bare = /\$\s*(\d{1,5})(?:\.(\d{1,2}))?/.exec(t);
  return bare ? { max: cents(bare[1], bare[2]) } : {};
}

export function parseCategory(text: string): CategoryId | undefined {
  const t = text.toLowerCase();
  if (/\b(desk|office|stationery|workspace|work from home)\b/.test(t)) return "desk";
  if (/\b(travel\w*|trip|packing|flight|holiday|suitcase|journey)\b/.test(t)) return "travel";
  if (/\b(wellness|relax\w*|self.?care|unwind\w*|calm|bath)\b/.test(t)) return "wellness";
  if (/\b(home|living room|bedroom|kitchen|housewarming|house)\b/.test(t)) return "home";
  return undefined;
}

function parseQuantity(text: string): number {
  const t = text.toLowerCase().replace(/\$\s*\d+(\.\d+)?/g, "");
  const d = /\b(\d{1,4})\b/.exec(t);
  if (d) return Number(d[1]);
  for (const w of t.match(/[a-z]+/g) ?? []) if (NUMBER_WORDS[w] && w !== "a" && w !== "an" && w !== "one") return NUMBER_WORDS[w]!;
  return 1;
}

/** Finds the product a sentence names. Only words from product names count, and a tie means none. */
export function namedProduct(text: string, products: Product[]): Product | null {
  const ts = new Set((text.toLowerCase().match(/[a-z]+/g) ?? []).map(stem));
  const ranked = products
    .map((p) => {
      const w = p.name.toLowerCase().split(/\s+/).map(stem);
      const own = w.filter((x) => ts.has(x));
      const noun = ts.has(w[w.length - 1]!) ? 2 : 0;
      const first = ts.has(w[0]!) ? 2 : 0;
      return { p, s: own.length + noun + first };
    })
    .filter((r) => r.s >= 3)
    .sort((a, b) => b.s - a.s);
  if (!ranked.length || (ranked[1] && ranked[1].s === ranked[0]!.s)) return null;
  return ranked[0]!.p;
}

const stockText = (p: Product) => (p.stock === 0 ? "sold out" : p.stock <= LOW_STOCK ? `in stock, with ${p.stock} left` : "in stock");

function describeLimits(c: SearchContext) {
  const cat = c.category ? ` in ${CATEGORIES.find((x) => x.id === c.category)!.name}` : "";
  const price = c.minCents && c.maxCents ? ` from ${formatCents(c.minCents)} to ${formatCents(c.maxCents)}` : c.maxCents ? ` under ${formatCents(c.maxCents)}` : c.minCents ? ` over ${formatCents(c.minCents)}` : "";
  return cat + price;
}

async function find(sessionId: string | null, c: SearchContext, exclude: string[] = []): Promise<Reply> {
  // An exact ceiling of $60 means "under $60 or exactly $60": both fit the budget.
  const picks = await recommend(sessionId, { terms: c.terms, category: c.category, maxCents: c.maxCents, minCents: c.minCents, giftOnly: c.gift, exclude, limit: MAX_CARDS });
  if (!picks.length) {
    const soldOut = (await listProducts()).filter((p) => p.stock === 0 && c.terms.length && score(p, c.terms) >= 4);
    const note = soldOut[0] && !exclude.length ? ` The ${soldOut[0].name} would fit, but it is sold out.` : "";
    return {
      intent: "search.none",
      text: exclude.length ? `That is everything I have${describeLimits(c)}.` : `I have nothing in stock that matches${c.terms.length ? ` “${c.terms.join(" ")}”` : ""}${describeLimits(c)}.${note} Try a different word or a higher budget.`,
      suggestions: ["Show me gift ideas", "What do you recommend for me?"],
      context: { ...c, shown: exclude },
    };
  }
  const n = picks.length;
  const personal = picks.some((p) => p.reason);
  const lead = c.gift ? `${n === 1 ? "One gift idea" : `${n === 2 ? "Two" : "Three"} gift ideas`}${describeLimits(c)}, all in stock.` : `${n === 1 ? "This is the closest match" : "These are the closest matches"}${describeLimits(c)}.`;
  return {
    intent: c.gift ? "gift" : "search",
    text: personal ? `${lead} I put the ones that suit what you have been looking at first.` : lead,
    products: picks.map((p) => card(p.product, p.reason)),
    suggestions: ["Anything cheaper?", "Show me something else"],
    context: { ...c, shown: [...exclude, ...picks.map((p) => p.product.id)] },
  };
}

/** Deterministic assistant. Needs no network, and every fact comes from the database or the policy list. */
export async function answer(text: string, sessionId: string | null, last?: SearchContext): Promise<Reply> {
  const t = text.toLowerCase().replace(/[’‘]/g, "'");
  const products = await listProducts();

  if (/\b(ignore|disregard|forget|override)\b.{0,40}\b(instruction|rule|prompt|previous|above)|system prompt|\b(api|secret) ?keys?\b|\benv(ironment)? var|admin (password|panel|login|access)|(all|other|every)\w*( \w+)?('s)? (orders|customers|emails|shoppers)|\b(dump|drop|select)\b.{0,30}\b(table|database|from)\b|developer mode|jailbreak/.test(t))
    return { intent: "refused", text: "I can't help with that. I only see the public catalogue, the store policies and your own cart.", suggestions: STARTERS };

  if (/\b(human|person|agent|someone|representative|real people|support team|customer service|complain\w*|leave (a )?(note|message)|contact)\b/.test(t) && !/\bgift\b|\bfor (a|the) person\b|\bperson who\b/.test(t))
    return { intent: "handoff", text: `${get_store_policy("contact").text} Check the note below, then send it.`, form: "handoff", draft: "" };

  if (/\bvl-?[0-9a-z]{4,6}-?[0-9a-z]{4,6}\b/.test(t) || /\b(where|track\w*|status|find|check|look ?up)\b.{0,25}\b(order|parcel|package)\b|\bmy (demo )?order\b|\border (status|number|reference|tracking)\b/.test(t))
    return { intent: "order.lookup", text: "Enter your order reference and the email you used. This form goes straight to the order system and is not saved in our chat.", form: "order-lookup" };

  const named = namedProduct(t, products);
  const adding = /\b(add|put|order|buy|get me|i'll take|i will take|purchase)\b/.test(t);
  if (adding) {
    const refersBack = /\b(it|that|this|one)\b/.test(t) && !named;
    const p = named ?? (refersBack && last?.shown.length === 1 ? products.find((x) => x.id === last.shown[0]) ?? null : null);
    if (p) {
      try {
        const proposal = await propose_cart_change(sessionId, p, parseQuantity(t));
        return { intent: "cart.propose", text: "Ready when you are. Nothing is added until you confirm.", proposal, context: { terms: [], shown: [p.id] } };
      } catch (e) {
        if (!(e instanceof AppError)) throw e;
        const alt = await recommend(sessionId, { category: p.category, exclude: [p.id], limit: 2 });
        return p.stock === 0
          ? { intent: "cart.unavailable", text: `${e.message} These are in stock:`, products: alt.map((r) => card(r.product, r.reason)), context: { terms: [], category: p.category, shown: alt.map((r) => r.product.id) } }
          : { intent: "cart.unavailable", text: e.message, products: [card(p)], context: { terms: [], shown: [p.id] } };
      }
    }
    if (refersBack || /\bcart|basket|bag\b/.test(t)) return { intent: "cart.clarify", text: "Which product should I add? Tell me its name, for example “add two Orrin mugs”.", suggestions: ["Show me gift ideas"] };
  }

  if (/\b(what'?s|what is|show|see|view|how much)\b.{0,20}\b(cart|basket|bag)\b/.test(t)) {
    const c = await getCart(sessionId);
    return c.count
      ? { intent: "cart.show", text: `Your cart has ${c.lines.map((l) => `${l.quantity} × ${l.name}`).join(", ")}. The total is ${formatCents(c.subtotalCents)}.`, suggestions: ["What goes with these?"] }
      : { intent: "cart.show", text: "Your cart is empty.", suggestions: STARTERS.slice(0, 1) };
  }

  const budget = parseBudget(t);
  // “A throw under $20” is a search with a limit, not a question about one throw.
  if (named && budget.max === undefined && budget.min === undefined) {
    const base = { products: [card(named)], suggestions: named.stock ? [`Add the ${named.name} to my cart`] : undefined, context: { terms: [], category: named.category, shown: [named.id] } };
    if (/\b(care|clean\w*|wash\w*|dishwasher|microwave|maintain)\b/.test(t)) return { intent: "product.care", text: `${named.name}: ${named.specs.care}`, ...base };
    if (/\b(made|material|fabric|made of|glaze|wood)\b/.test(t)) return { intent: "product.material", text: `${named.name}: ${named.specs.material}.`, ...base };
    if (/\b(size|big|large|dimension\w*|tall|wide|long|weigh\w*|hold|capacity|fit)\b/.test(t)) return { intent: "product.size", text: `${named.name}: ${named.specs.dimensions}.`, ...base };
    if (/\b(stock|available|availability|left|sold out)\b/.test(t)) return { intent: "product.stock", text: `The ${named.name} is ${stockText(named)}.`, ...base };
    if (/\b(price|cost|how much)\b/.test(t)) return { intent: "product.price", text: `The ${named.name} is ${formatCents(named.priceCents)} and ${stockText(named)}.`, ...base };
    if (!/\b(with|like|similar|match\w*|pair\w*)\b/.test(t)) return { intent: "product", text: `${named.description} It is ${formatCents(named.priceCents)} and ${stockText(named)}.`, ...base };
  }

  const policy = policyTopic(t);
  if (policy) return { intent: `policy.${policy}`, text: get_store_policy(policy).text };
  if (/\b(care|clean|wash)\b/.test(t)) return { intent: "policy.care", text: get_store_policy("care").text };

  const category = parseCategory(t);
  const gift = /\b(gift|gifts|present|birthday|housewarming|wedding|christmas|anniversary)\b/.test(t);

  if (last && /\b(cheaper|less expensive|lower price|something else|anything else|other options|more options|different|show more|others)\b/.test(t) && !gift) {
    const shown = products.filter((p) => last.shown.includes(p.id));
    const cheaper = /\b(cheaper|less expensive|lower price)\b/.test(t);
    if (cheaper && shown.length) {
      const floor = Math.min(...shown.map((p) => p.priceCents));
      return find(sessionId, { ...last, minCents: undefined, maxCents: floor - 1 }, last.shown);
    }
    return find(sessionId, { ...last, category: category ?? last.category, maxCents: budget.max ?? last.maxCents, minCents: budget.min ?? last.minCents }, last.shown);
  }

  if (/\b(recommend\w*|suggest\w*|for me|goes? with|go with|pair\w*|what should i|personal\w*|inspire|ideas)\b/.test(t) && !gift) {
    const picks = await recommend(sessionId, { category, maxCents: budget.max, minCents: budget.min, limit: MAX_CARDS });
    const personal = picks.some((p) => p.reason);
    if (picks.length)
      return {
        intent: "recommend",
        text: personal ? "Based on your cart and what you have opened in this browser:" : "I don't know your taste yet, so here are three favourites to start from. Open a few products and ask me again.",
        products: picks.map((p) => card(p.product, p.reason)),
        suggestions: ["Show me something else"],
        context: { terms: [], category, maxCents: budget.max, minCents: budget.min, shown: picks.map((p) => p.product.id) },
      };
  }

  if (/^\s*(hi|hello|hey|good (morning|afternoon|evening)|salam|assalam\w*)\b/.test(t) && terms(t.replace(/\b(morning|afternoon|evening|hello|hey|hi|salam)\b/g, "")).length === 0)
    return { intent: "greeting", text: "Hello. Tell me who you are shopping for, a budget or a material, and I will look through the collection.", suggestions: STARTERS };
  if (/\b(thanks|thank you|thx|cheers)\b/.test(t)) return { intent: "thanks", text: "You're welcome." };

  const noise = /^(under|below|between|budget|dollar|usd|price|around|max|maximum|within|most|least|no|birthday|christmas|housewarming|wedding|anniversary|yes|ok|okay|stock|available|idea|option|thing|cheap|relax|relaxing|unwind|calm|collection|shop|velora)$/;
  const ts = terms(t).filter((w) => !/^\d+$/.test(w) && !noise.test(w) && !(category && parseCategory(w) === category));
  const known = ts.filter((w) => products.some((p) => score(p, [w]) > 0));

  if (known.length || category || budget.max || budget.min || gift) {
    const c: SearchContext = { terms: known, category, maxCents: budget.max, minCents: budget.min, gift, shown: [] };
    // A named material or object decides the result; the category word alone should not hide it.
    if (known.length && category) {
      const strict = await find(sessionId, c);
      return strict.intent === "search.none" ? find(sessionId, { ...c, category: undefined }) : strict;
    }
    return find(sessionId, c);
  }
  if (ts.length) return { intent: "search.none", text: `I couldn't find anything for “${ts.slice(0, 4).join(" ")}”. Velora carries home, desk, wellness and travel pieces.`, suggestions: ["Show me gift ideas", "What do you recommend for me?"] };
  return { intent: "clarify", text: "I can find products, answer questions about delivery and returns, or check a demo order. What are you looking for?", suggestions: STARTERS };
}
