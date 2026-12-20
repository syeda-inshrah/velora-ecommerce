import { spawn } from "node:child_process";
import fs from "node:fs";

// Starts the built app on a fresh throwaway database for the browser tests.
void (async () => {
  fs.rmSync("test-results/db", { recursive: true, force: true });
  const { createAdmin } = await import("../src/lib/auth");
  createAdmin(process.env.E2E_ADMIN_EMAIL!, process.env.E2E_ADMIN_PASSWORD!);
  const { closeDb } = await import("../src/lib/db");
  closeDb();
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", process.argv[2] ?? "3510", "-H", "127.0.0.1"], { stdio: "inherit" });
  for (const s of ["SIGTERM", "SIGINT"] as const) process.on(s, () => child.kill(s));
  child.on("exit", (c) => process.exit(c ?? 0));
})();
