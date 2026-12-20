import { z } from "zod";
import { parseDollars } from "./money";
import { APPROVED_IMAGES } from "./seed";
import { CATEGORIES, MAX_QTY, ORDER_STATUSES } from "./types";

const ids = CATEGORIES.map((c) => c.id) as [string, ...string[]];
export const categorySchema = z.enum(ids as unknown as ["home", "desk", "wellness", "travel"], "Choose a category.");
const quantity = z.number("Enter a whole number.").int("Enter a whole number.").min(1, "Choose at least 1.").max(MAX_QTY, `Choose ${MAX_QTY} or fewer.`);
const productId = z.string().min(1).max(80);
const line = (min: number, max: number, what: string) =>
  z.string(`Enter ${what}.`).trim().min(min, `Enter ${what}.`).max(max, `Keep this under ${max} characters.`).refine((s) => !/[\u0000-\u0008\u000b-\u001f\u007f<>]/.test(s), "Remove the < and > characters.");

export const cartAddSchema = z.object({ productId, quantity });
export const cartSetSchema = z.object({ productId, quantity });
export const cartRemoveSchema = z.object({ productId });
export const viewSchema = z.object({ productId });

const email = z.string("Enter an email address.").trim().max(120, "That email is too long.").pipe(z.email("Enter an email address like sam@example.com."));
export const checkoutSchema = z.object({
  name: line(2, 80, "a name"),
  email,
  idempotencyKey: z.string().regex(/^[\w-]{16,64}$/, "Reload the page and try again."),
  expectedSubtotalCents: z.number().int().min(0),
});
export const lookupSchema = z.object({ reference: z.string("Enter your order reference.").trim().min(1, "Enter your order reference.").max(40, "That reference is too long."), email });
export const loginSchema = z.object({ email, password: z.string("Enter your password.").min(1, "Enter your password.").max(200, "That password is too long.") });
export const chatSchema = z.object({ message: z.string("Type a message.").trim().min(1, "Type a message.").max(500, "Keep your message under 500 characters.") });
export const handoffSchema = z.object({
  message: line(5, 600, "a message of at least 5 characters"),
  contact: z.union([z.literal(""), email]).optional(),
});

export const productSchema = z.object({
  name: line(2, 80, "a product name"),
  slug: z.string("Enter a web address.").trim().max(80, "Keep this under 80 characters.").regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens."),
  description: line(20, 600, "a description of at least 20 characters"),
  category: categorySchema,
  price: z.string("Enter a price.").transform((s, ctx) => {
    const c = parseDollars(s);
    if (c === null || c < 100 || c > 1_000_000) {
      ctx.addIssue({ code: "custom", message: "Enter a price from 1.00 to 10,000.00, without commas." });
      return z.NEVER;
    }
    return c;
  }),
  stock: z.number("Enter a whole number.").int("Enter a whole number.").min(0, "Stock cannot be negative.").max(9999, "Enter 9,999 or fewer."),
  active: z.boolean(),
  tags: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9 -]{1,24}$/, "Tags use letters, numbers and hyphens.")).max(20, "Use 20 tags or fewer."),
  material: line(2, 160, "a material"),
  dimensions: line(2, 160, "dimensions"),
  care: line(2, 240, "care instructions"),
  imagePath: z.enum(APPROVED_IMAGES as [string, ...string[]], "Choose one of the approved images."),
});
export type ProductInput = z.infer<typeof productSchema>;
export const productPatchSchema = productSchema.extend({ expectedStock: z.number().int().min(0) });

export const statusSchema = z.object({ to: z.enum(ORDER_STATUSES), from: z.enum(ORDER_STATUSES) });
export const resetSchema = z.object({ confirm: z.literal("RESET", "Type RESET to confirm.") });
export const handoffStateSchema = z.object({ state: z.enum(["new", "resolved"]) });
