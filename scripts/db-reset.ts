import { loadEnv } from "./env";

loadEnv();
void (async () => {
  if (!process.argv.includes("--yes")) {
    console.error("This clears all demo orders, carts, chats and product edits. Admin accounts stay.\nRun: npm run db:reset -- --yes");
    process.exit(1);
  }
  const { getDb } = await import("../src/lib/db");
  const { resetDemo } = await import("../src/lib/seed");
  resetDemo(getDb());
  console.log("Demo data restored.");
})();
