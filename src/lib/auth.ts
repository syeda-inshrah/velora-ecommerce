import bcrypt from "bcryptjs";
import { getDb, now } from "./db";
import { AppError } from "./errors";
import { clearRateLimit, rateLimit } from "./ratelimit";
import { normalizeEmail, randomId, randomToken, sha256 } from "./tokens";

const TTL = 8 * 3_600_000;
// Compared when the account does not exist, so both failures take the same time.
const DUMMY = bcrypt.hashSync("not-a-real-password", 11);

export type Admin = { id: string; email: string };

export function createAdmin(email: string, password: string) {
  if (password.length < 12) throw new Error("The admin password needs at least 12 characters.");
  getDb()
    .prepare("INSERT INTO users VALUES (?,?,?,'admin',?) ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash")
    .run(randomId("usr"), normalizeEmail(email), bcrypt.hashSync(password, 11), now());
  getDb().prepare("DELETE FROM admin_sessions WHERE user_id = (SELECT id FROM users WHERE email = ?)").run(normalizeEmail(email));
}

export async function login(email: string, password: string, ip: string): Promise<{ token: string; maxAge: number }> {
  const e = normalizeEmail(email);
  rateLimit("login-ip", ip, 20, 15 * 60_000);
  rateLimit("login-email", e, 8, 15 * 60_000);
  const db = getDb();
  const u = db.prepare("SELECT id, password_hash FROM users WHERE email = ?").get(e) as { id: string; password_hash: string } | undefined;
  const ok = await bcrypt.compare(password, u?.password_hash ?? DUMMY);
  if (!u || !ok) throw new AppError(401, "bad_login", "That email and password do not match an admin account.");
  clearRateLimit("login-email", e);
  db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").run(now());
  const token = randomToken();
  db.prepare("INSERT INTO admin_sessions VALUES (?,?,?,?)").run(sha256(token), u.id, now(), new Date(Date.now() + TTL).toISOString());
  return { token, maxAge: TTL / 1000 };
}

export function adminForToken(token: string | undefined): Admin | null {
  if (!token) return null;
  const r = getDb().prepare("SELECT u.id, u.email FROM admin_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.role = 'admin'").get(sha256(token), now()) as Admin | undefined;
  return r ?? null;
}

export function logout(token: string | undefined) {
  if (token) getDb().prepare("DELETE FROM admin_sessions WHERE token_hash = ?").run(sha256(token));
}
