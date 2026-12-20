import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { env } from "./env";
import { seedAll } from "./seed";

export type Db = Database.Database;

const g = globalThis as unknown as { __veloraDb?: { path: string; db: Db } };

export function getDb(): Db {
  const file = env().databasePath;
  if (g.__veloraDb?.path === file && g.__veloraDb.db.open) return g.__veloraDb.db;
  const db = openDb(file);
  g.__veloraDb = { path: file, db };
  return db;
}

export function closeDb() {
  g.__veloraDb?.db.close();
  g.__veloraDb = undefined;
}

export function openDb(file: string): Db {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file, { timeout: 5000 });
  // A rollback journal rather than WAL: WAL shared memory is unreliable on mounted Windows drives.
  db.pragma("journal_mode = DELETE");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

function migrate(db: Db) {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
  const dir = path.join(/*turbopackIgnore: true*/ process.cwd(), "migrations");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  db.transaction(() => {
    const applied = new Set(db.prepare("SELECT name FROM schema_migrations").pluck().all());
    const fresh = applied.size === 0;
    for (const f of files) {
      if (applied.has(f)) continue;
      db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
      db.prepare("INSERT INTO schema_migrations VALUES (?, ?)").run(f, now());
    }
    if (fresh) seedAll(db);
  }).immediate();
}

export const now = () => new Date().toISOString();
