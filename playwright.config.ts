import { defineConfig } from "@playwright/test";

/**
 * Runs against its own production server on port 3510 with its own database, so it never touches the
 * preview on 3500 or its data. Build first: npm run build
 */
const PORT = 3510;
export const E2E_ADMIN = { email: "e2e@velora.example", password: "e2e-only-password-1" };

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1440, height: 900 }, trace: "retain-on-failure" },
  webServer: {
    command: `npx tsx scripts/e2e-server.ts ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    timeout: 180_000,
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 5000 },
    env: {
      DEMO_MODE: "true", DATABASE_URL: "", PGLITE_DIR: "test-results/db/pglite", AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-0000", APP_ORIGIN: `http://localhost:${PORT}`,
      AI_PROVIDER: "rules", GROQ_API_KEY: "", GROQ_MODEL: "", EMAIL_TRANSPORT: "outbox", DEMO_TEST_RECIPIENT: "", SMTP_HOST: "", N8N_WEBHOOK_URL: "", N8N_WEBHOOK_SECRET: "",
      E2E_ADMIN_EMAIL: E2E_ADMIN.email, E2E_ADMIN_PASSWORD: E2E_ADMIN.password,
    },
  },
});
