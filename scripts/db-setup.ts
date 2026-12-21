import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { loadEnv } from "./env";

if (!fs.existsSync(".env.local")) {
  const text = fs.readFileSync(".env.example", "utf8").replace(/^AUTH_SECRET=$/m, `AUTH_SECRET=${randomBytes(32).toString("hex")}`);
  fs.writeFileSync(".env.local", text, { mode: 0o600 });
  console.log("Created .env.local with a new random AUTH_SECRET.");
}
loadEnv();

void (async () => {
  const { db, closeDb, driver } = await import("../src/lib/db");
  const d = await driver();
  if (d.kind === "postgres") {
    // Remote databases are only changed by the explicit command.
    const { migrate } = await import("../src/lib/migrate");
    await migrate(d);
  }
  const n = async (t: string) => db.value<number>(`SELECT COUNT(*) FROM ${t}`);
  console.log(`Database ready (${d.kind}): ${await n("products")} products, ${await n("orders")} orders, ${await n("users")} admin account(s).`);
  if (!(await n("users"))) console.log("Next: npm run admin:create");
  await closeDb();
})();
