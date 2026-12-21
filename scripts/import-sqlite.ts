import fs from "node:fs";
import { loadEnv } from "./env";

/**
 * One-time copy of the old SQLite demo database into the current database (local PGlite, or
 * DATABASE_URL). Only runs into an empty store, copies every row as it is, and never changes the
 * SQLite file. Usage: npm run db:import-sqlite [-- path/to/velora.db]
 */
loadEnv();
const TABLES = ["products", "users", "admin_sessions", "carts", "cart_items", "orders", "order_items", "order_events", "assistant_sessions",
  "assistant_messages", "handoffs", "activity", "outbox", "rate_limits", "product_views"];
const IDENTITY = new Set(["order_events", "assistant_messages", "activity"]);

void (async () => {
  const file = process.argv[2] ?? "data/velora.db";
  if (!fs.existsSync(file)) throw new Error(`No SQLite file at ${file}.`);
  const { default: Database } = await import("better-sqlite3");
  const src = new Database(file, { readonly: true, fileMustExist: true });
  const { db, closeDb, driver } = await import("../src/lib/db");
  const d = await driver();
  if (d.kind === "postgres") await (await import("../src/lib/migrate")).migrate(d);
  const real = await db.value<number>("SELECT COUNT(*) FROM orders WHERE session_id <> 'seed'");
  const users = await db.value<number>("SELECT COUNT(*) FROM users");
  if (real || users) throw new Error("The target already has demo orders or admin accounts. Nothing was copied.");

  await db.tx(async () => {
    // The target was seeded when it was created: replace that seed with the SQLite rows.
    for (const t of [...TABLES].reverse()) await db.run(`DELETE FROM ${t}`);
    for (const t of TABLES) {
      const rows = src.prepare(`SELECT * FROM ${t}`).all() as Record<string, unknown>[];
      for (const r of rows) {
        const cols = Object.keys(r);
        await db.run(`INSERT INTO ${t} (${cols.join(",")}) ${IDENTITY.has(t) ? "OVERRIDING SYSTEM VALUE " : ""}VALUES (${cols.map(() => "?").join(",")})`, ...cols.map((c) => r[c]));
      }
      if (IDENTITY.has(t)) await db.run(`SELECT setval(pg_get_serial_sequence('${t}', 'id'), COALESCE((SELECT MAX(id) FROM ${t}), 0) + 1, false)`);
      console.log(`${t}: ${rows.length}`);
    }
  });
  src.close();
  await closeDb();
  console.log(`Copied from ${file}. The SQLite file was not changed.`);
})().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
