import { AsyncLocalStorage } from "node:async_hooks";
import { env } from "./env";

/**
 * One Postgres dialect everywhere.
 * - DATABASE_URL set (postgres://…): node-postgres pool, used with Neon in production.
 * - DATABASE_URL empty: PGlite, Postgres compiled to WebAssembly, in a local folder. Never on Vercel.
 *
 * Queries use `?` placeholders, numbered for Postgres here. A transaction is carried by
 * AsyncLocalStorage, so every helper called inside `tx` uses the same connection.
 */
export type Row = Record<string, unknown>;
type Result = { rows: Row[]; count: number };
type Conn = { query(text: string, params: unknown[]): Promise<Result>; exec(text: string): Promise<void> };
type Driver = Conn & { kind: "pglite" | "postgres"; tx<T>(fn: (c: Conn) => Promise<T>): Promise<T>; close(): Promise<void>; raw: unknown };

const INT8 = 20;
const NUMERIC = 1700;
const toNumber = (v: string) => Number(v);

const g = globalThis as unknown as { __veloraDb?: { key: string; ready: Promise<Driver> } };
const current = new AsyncLocalStorage<Conn>();

function numbered(text: string) {
  let i = 0;
  return text.replace(/\?/g, () => `$${++i}`);
}

async function openPglite(dir: string): Promise<Driver> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (!dir.startsWith("memory://")) (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const pg = new PGlite(dir, { parsers: { [INT8]: toNumber, [NUMERIC]: toNumber } });
  await pg.waitReady;
  const conn = (q: Pick<typeof pg, "query" | "exec">): Conn => ({
    query: async (t, p) => {
      const r = await q.query<Row>(t, p);
      return { rows: r.rows, count: r.affectedRows ?? 0 };
    },
    exec: async (t) => void (await q.exec(t)),
  });
  return { kind: "pglite", ...conn(pg), tx: (fn) => pg.transaction((t) => fn(conn(t))), close: () => pg.close(), raw: pg };
}

async function openPostgres(url: string): Promise<Driver> {
  const { default: pg } = await import("pg");
  pg.types.setTypeParser(INT8, toNumber);
  pg.types.setTypeParser(NUMERIC, toNumber);
  // Small pool: serverless functions run many instances, and Neon's pooled endpoint multiplexes them.
  const pool = new pg.Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL_MAX || 3), idleTimeoutMillis: 10_000, connectionTimeoutMillis: 10_000 });
  pool.on("error", (e) => console.error("Idle database connection failed", e.message));
  const conn = (c: { query: typeof pool.query }): Conn => ({
    query: async (t, p) => {
      const r = await c.query(t, p);
      return { rows: r.rows as Row[], count: r.rowCount ?? 0 };
    },
    exec: async (t) => void (await c.query(t)),
  });
  return {
    kind: "postgres",
    ...conn(pool),
    raw: pool,
    close: () => pool.end(),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const out = await fn(conn(client as unknown as { query: typeof pool.query }));
        await client.query("COMMIT");
        return out;
      } catch (e) {
        await client.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
  };
}

async function open(): Promise<Driver> {
  const { databaseUrl, pgliteDir } = env();
  if (databaseUrl) return openPostgres(databaseUrl);
  const d = await openPglite(pgliteDir);
  // Locally the schema follows the code: pending migrations run on first use, and a new database is seeded.
  const { migrate } = await import("./migrate");
  await migrate(d, { seedIfNew: true });
  return d;
}

export function driver(): Promise<Driver> {
  const { databaseUrl, pgliteDir } = env();
  const key = databaseUrl || pgliteDir;
  if (g.__veloraDb?.key !== key) {
    const ready = open();
    g.__veloraDb = { key, ready };
    ready.catch(() => { if (g.__veloraDb?.ready === ready) g.__veloraDb = undefined; });
  }
  return g.__veloraDb!.ready;
}

export async function closeDb() {
  const d = g.__veloraDb;
  g.__veloraDb = undefined;
  if (d) await (await d.ready.catch(() => null))?.close();
}

async function conn(): Promise<Conn> {
  return current.getStore() ?? (await driver());
}

function explain(e: unknown): never {
  // 42P01: undefined table. The usual cause in production is a database that was never migrated.
  if ((e as { code?: string })?.code === "42P01") console.error("Database table missing. Run `npm run db:migrate` against this DATABASE_URL.");
  throw e;
}

async function query(text: string, params: unknown[]): Promise<Result> {
  return (await conn()).query(numbered(text), params).catch(explain);
}

export const db = {
  /** All rows. */
  all: async <T = Row>(text: string, ...params: unknown[]) => (await query(text, params)).rows as T[],
  /** First row, or undefined. */
  get: async <T = Row>(text: string, ...params: unknown[]) => (await query(text, params)).rows[0] as T | undefined,
  /** First column of the first row. */
  value: async <T = unknown>(text: string, ...params: unknown[]) => {
    const r = (await query(text, params)).rows[0];
    return (r ? Object.values(r)[0] : undefined) as T | undefined;
  },
  /** First column of every row. */
  column: async <T = unknown>(text: string, ...params: unknown[]) => (await query(text, params)).rows.map((r) => Object.values(r)[0]) as T[],
  /** Number of rows changed. */
  run: async (text: string, ...params: unknown[]) => (await query(text, params)).count,
  /** Runs `fn` in one transaction. Nested calls join the outer one. */
  tx: async <T>(fn: () => Promise<T>): Promise<T> => {
    if (current.getStore()) return fn();
    return (await driver()).tx((c) => current.run(c, fn)).catch(explain);
  },
};

/** Postgres error code for a unique violation, with the constraint that failed. */
export const uniqueViolation = (e: unknown, constraint: string) =>
  (e as { code?: string })?.code === "23505" && String((e as { constraint?: string }).constraint ?? "").includes(constraint);

export const now = () => new Date().toISOString();
