import { getDb } from "./db";
import { AppError } from "./errors";
import { sha256 } from "./tokens";

/** Fixed-window limiter, persisted so a restart does not reset it. Keys are hashed. */
export function rateLimit(scope: string, key: string, limit: number, windowMs: number) {
  const db = getDb();
  const k = `${scope}:${sha256(key).slice(0, 24)}`;
  const t = Date.now();
  const count = db
    .prepare(
      `INSERT INTO rate_limits (key, count, reset_at) VALUES (@k, 1, @reset)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN reset_at <= @t THEN 1 ELSE count + 1 END,
         reset_at = CASE WHEN reset_at <= @t THEN @reset ELSE reset_at END
       RETURNING count`,
    )
    .pluck()
    .get({ k, t, reset: t + windowMs }) as number;
  if (Math.random() < 0.01) db.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").run(t);
  if (count > limit) throw new AppError(429, "rate_limited", "Too many attempts. Wait a few minutes, then try again.");
}

export function clearRateLimit(scope: string, key: string) {
  getDb().prepare("DELETE FROM rate_limits WHERE key = ?").run(`${scope}:${sha256(key).slice(0, 24)}`);
}
