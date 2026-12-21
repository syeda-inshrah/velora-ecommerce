import fs from "node:fs";
import path from "node:path";
import type { Row } from "./db";

type Conn = { query(text: string, params: unknown[]): Promise<{ rows: Row[] }>; exec(text: string): Promise<void> };
type Target = { tx<T>(fn: (c: Conn) => Promise<T>): Promise<T> };

export const MIGRATIONS_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), "migrations");

export function migrationFiles(): string[] {
  return fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
}

/**
 * Applies pending migrations in one transaction, under an advisory lock so two deploys cannot
 * migrate at once. Never drops or rewrites data. Returns the names it applied.
 */
export async function migrate(d: Target, opts: { seedIfNew?: boolean } = {}): Promise<string[]> {
  return d.tx(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(724501)", []);
    await c.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
    const applied = new Set((await c.query("SELECT name FROM schema_migrations", [])).rows.map((r) => r.name as string));
    const fresh = applied.size === 0;
    const done: string[] = [];
    for (const f of migrationFiles()) {
      if (applied.has(f)) continue;
      await c.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, f), "utf8"));
      await c.query("INSERT INTO schema_migrations VALUES ($1, $2)", [f, new Date().toISOString()]);
      done.push(f);
    }
    if (fresh && opts.seedIfNew) {
      const { seedAll } = await import("./seed");
      await seedAll(c);
    }
    return done;
  });
}
