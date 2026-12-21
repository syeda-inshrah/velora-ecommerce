import { db } from "./db";
import { AppError } from "./errors";
import { sha256 } from "./tokens";

/** Fixed-window limiter, persisted so a restart does not reset it. Keys are hashed. */
export async function rateLimit(scope: string, key: string, limit: number, windowMs: number) {
  const k = `${scope}:${sha256(key).slice(0, 24)}`;
  const t = Date.now();
  // One atomic upsert, so parallel requests each get their own count.
  const count = (await db.value<number>(
    `INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
       reset_at = CASE WHEN rate_limits.reset_at <= ? THEN excluded.reset_at ELSE rate_limits.reset_at END
     RETURNING count`,
    k, t + windowMs, t, t,
  ))!;
  if (Math.random() < 0.01) await db.run("DELETE FROM rate_limits WHERE reset_at <= ?", t);
  if (count > limit) throw new AppError(429, "rate_limited", "Too many attempts. Wait a few minutes, then try again.");
}

export async function clearRateLimit(scope: string, key: string) {
  await db.run("DELETE FROM rate_limits WHERE key = ?", `${scope}:${sha256(key).slice(0, 24)}`);
}
