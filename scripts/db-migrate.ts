import { loadEnv } from "./env";

// Usage: npm run db:migrate [-- --no-seed]
// Applies pending migrations, then adds any missing products and, into an empty store only, the sample orders.
// Never deletes or overwrites data, so it is safe to run on every deploy.
loadEnv();
void (async () => {
  const { closeDb, driver } = await import("../src/lib/db");
  const { migrate } = await import("../src/lib/migrate");
  const { seedAll } = await import("../src/lib/seed");
  const d = await driver();
  const target = d.kind === "postgres" ? new URL(process.env.DATABASE_URL!).host : "local PGlite";
  const applied = await migrate(d);
  console.log(applied.length ? `Applied to ${target}: ${applied.join(", ")}` : `${target}: schema is up to date.`);
  if (!process.argv.includes("--no-seed")) {
    const s = await seedAll();
    console.log(`Seed: ${s.products} product(s) and ${s.sampleOrders} sample order(s) added. Existing rows were left as they were.`);
  }
  await closeDb();
})().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
