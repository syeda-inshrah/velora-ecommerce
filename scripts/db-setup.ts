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
  const { getDb } = await import("../src/lib/db");
  const db = getDb();
  const n = (t: string) => db.prepare(`SELECT COUNT(*) FROM ${t}`).pluck().get();
  console.log(`Database ready: ${n("products")} products, ${n("orders")} orders, ${n("users")} admin account(s).`);
  if (!n("users")) console.log("Next: npm run admin:create");
})();
