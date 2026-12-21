import bcrypt from "bcryptjs";
import { db, now } from "./db";
import { AppError } from "./errors";
import { clearRateLimit, rateLimit } from "./ratelimit";
import { normalizeEmail, randomId, randomToken, sha256 } from "./tokens";

const TTL = 8 * 3_600_000;
// Compared when the account does not exist, so both failures take the same time.
const DUMMY = bcrypt.hashSync("not-a-real-password", 11);

export type Admin = { id: string; email: string };

export async function createAdmin(email: string, password: string) {
  if (password.length < 12) throw new Error("The admin password needs at least 12 characters.");
  const e = normalizeEmail(email);
  await db.tx(async () => {
    await db.run("INSERT INTO users VALUES (?,?,?,'admin',?) ON CONFLICT (email) DO UPDATE SET password_hash = excluded.password_hash", randomId("usr"), e, bcrypt.hashSync(password, 11), now());
    await db.run("DELETE FROM admin_sessions WHERE user_id = (SELECT id FROM users WHERE email = ?)", e);
  });
}

export async function login(email: string, password: string, ip: string): Promise<{ token: string; maxAge: number }> {
  const e = normalizeEmail(email);
  await rateLimit("login-ip", ip, 20, 15 * 60_000);
  await rateLimit("login-email", e, 8, 15 * 60_000);
  const u = await db.get<{ id: string; password_hash: string }>("SELECT id, password_hash FROM users WHERE email = ?", e);
  const ok = await bcrypt.compare(password, u?.password_hash ?? DUMMY);
  if (!u || !ok) throw new AppError(401, "bad_login", "That email and password do not match an admin account.");
  await clearRateLimit("login-email", e);
  await db.run("DELETE FROM admin_sessions WHERE expires_at <= ?", now());
  const token = randomToken();
  await db.run("INSERT INTO admin_sessions VALUES (?,?,?,?)", sha256(token), u.id, now(), new Date(Date.now() + TTL).toISOString());
  return { token, maxAge: TTL / 1000 };
}

export async function adminForToken(token: string | undefined): Promise<Admin | null> {
  if (!token) return null;
  const r = await db.get<Admin>("SELECT u.id, u.email FROM admin_sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND u.role = 'admin'", sha256(token), now());
  return r ?? null;
}

export async function logout(token: string | undefined) {
  if (token) await db.run("DELETE FROM admin_sessions WHERE token_hash = ?", sha256(token));
}
