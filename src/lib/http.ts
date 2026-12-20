import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import type { ZodType } from "zod";
import { adminForToken, type Admin } from "./auth";
import { env } from "./env";
import { AppError } from "./errors";
import { randomToken } from "./tokens";

export const SESSION_COOKIE = "velora_session";
export const ADMIN_COOKIE = "velora_admin";
const MAX_BODY = 16_384;

export const cookieOptions = (maxAge: number) => ({ httpOnly: true, sameSite: "lax" as const, secure: env().origin.startsWith("https:"), path: "/", maxAge });

type Ctx = { params: Promise<Record<string, string>> };
type Handler = (req: NextRequest, params: Record<string, string>) => unknown;

/** Wraps a route: same-origin check on writes, JSON errors, nothing internal in a response. */
export function route(fn: Handler) {
  return async (req: NextRequest, ctx: Ctx) => {
    try {
      if (req.method !== "GET") assertSameOrigin(req);
      const out = await fn(req, await ctx.params);
      return out instanceof NextResponse ? out : NextResponse.json(out ?? { ok: true }, { headers: { "cache-control": "no-store" } });
    } catch (e) {
      if (e instanceof AppError) return NextResponse.json({ error: { code: e.code, message: e.message, fields: e.fields } }, { status: e.status });
      console.error("Unhandled route error", e);
      return NextResponse.json({ error: { code: "server_error", message: "Something failed on our side. Try again in a moment." } }, { status: 500 });
    }
  };
}

export function adminRoute(fn: (req: NextRequest, admin: Admin, params: Record<string, string>) => unknown) {
  return route(async (req, params) => fn(req, await requireAdmin(), params));
}

function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const site = req.headers.get("sec-fetch-site");
  const host = req.headers.get("host");
  const ok = origin ? origin === env().origin || origin === `http://${host}` || origin === `https://${host}` : !site || site === "same-origin";
  if (!ok) throw new AppError(403, "bad_origin", "This request came from another site and was blocked.");
}

export async function readJson<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  if (!req.headers.get("content-type")?.startsWith("application/json")) throw new AppError(400, "bad_request", "Send JSON.");
  const text = await req.text();
  if (text.length > MAX_BODY) throw new AppError(413, "too_large", "That request is too large.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new AppError(400, "bad_request", "The request was not valid JSON.");
  }
  return validate(schema, raw);
}

export function validate<T>(schema: ZodType<T>, raw: unknown): T {
  const r = schema.safeParse(raw);
  if (r.success) return r.data;
  const fields: Record<string, string> = {};
  for (const i of r.error.issues) fields[i.path.join(".") || "form"] ??= i.message;
  throw new AppError(400, "invalid", Object.values(fields)[0] ?? "Check the form and try again.", fields);
}

/** Best available client address. Spoofable without a trusted proxy, so every sensitive limit has a second key. */
export const clientIp = (req: NextRequest) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";

export async function readSession(): Promise<string | null> {
  const v = (await cookies()).get(SESSION_COOKIE)?.value;
  return v && /^[\w-]{43}$/.test(v) ? v : null;
}

export async function ensureSession(): Promise<string> {
  const have = await readSession();
  if (have) return have;
  const id = randomToken();
  (await cookies()).set(SESSION_COOKIE, id, cookieOptions(30 * 86_400));
  return id;
}

export async function currentAdmin(): Promise<Admin | null> {
  return adminForToken((await cookies()).get(ADMIN_COOKIE)?.value);
}

export async function requireAdmin(): Promise<Admin> {
  const a = await currentAdmin();
  if (!a) throw new AppError(401, "unauthorized", "Sign in as an admin to continue.");
  return a;
}
