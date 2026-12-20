import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { authSecret } from "./env";

// No 0/O, 1/I/L, so a reference can be read aloud.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export const randomId = (prefix: string) => `${prefix}_${randomBytes(12).toString("hex")}`;
export const randomToken = () => randomBytes(32).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function randomReference() {
  const part = () => Array.from({ length: 5 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `VL-${part()}-${part()}`;
}
export const REFERENCE_PATTERN = /^VL-[2-9A-HJKMNP-Z]{5}-[2-9A-HJKMNP-Z]{5}$/;

export const normalizeEmail = (e: string) => e.trim().toLowerCase();
export const normalizeReference = (r: string) => r.trim().toUpperCase().replace(/\s+/g, "");

export function verificationHash(reference: string, email: string) {
  return createHmac("sha256", authSecret()).update(`order:${reference}:${normalizeEmail(email)}`).digest("hex");
}

export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
