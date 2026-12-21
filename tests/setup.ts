import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll } from "vitest";
import { closeDb } from "@/lib/db";

// Each test file gets its own throwaway database. No network providers are configured.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "velora-test-"));
Object.assign(process.env, {
  DEMO_MODE: "true", DATABASE_URL: "", PGLITE_DIR: `${dir}/pglite`, AUTH_SECRET: "test-secret-test-secret-test-secret-00", AI_PROVIDER: "rules",
  GROQ_API_KEY: "", GROQ_MODEL: "", EMAIL_TRANSPORT: "outbox", DEMO_TEST_RECIPIENT: "", SMTP_HOST: "", N8N_WEBHOOK_URL: "", N8N_WEBHOOK_SECRET: "",
});
afterAll(async () => {
  await closeDb();
  fs.rmSync(dir, { recursive: true, force: true });
});
