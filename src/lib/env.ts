import path from "node:path";

/** Reads configuration at call time so tests and scripts can change it. Unsafe settings throw. */
export function env() {
  const e = process.env;
  const url = e.DATABASE_URL || "file:./data/velora.db";
  if (!url.startsWith("file:")) throw new Error("DATABASE_URL must be a SQLite file: URL");
  const transport = e.EMAIL_TRANSPORT || "outbox";
  if (transport !== "outbox" && transport !== "smtp") throw new Error("EMAIL_TRANSPORT must be outbox or smtp");
  const provider = e.AI_PROVIDER || "rules";
  if (provider !== "rules" && provider !== "groq") throw new Error("AI_PROVIDER must be rules or groq");
  return {
    demoMode: e.DEMO_MODE === "true",
    databasePath: path.resolve(/*turbopackIgnore: true*/ process.cwd(), url.slice(5)),
    origin: e.APP_ORIGIN || "http://localhost:3500",
    provider: provider as "rules" | "groq",
    groqKey: e.GROQ_API_KEY || "",
    groqModel: e.GROQ_MODEL || "",
    transport: transport as "outbox" | "smtp",
    testRecipient: e.DEMO_TEST_RECIPIENT || "",
    smtp: { host: e.SMTP_HOST || "", port: Number(e.SMTP_PORT || 587), user: e.SMTP_USER || "", pass: e.SMTP_PASS || "", from: e.SMTP_FROM || "" },
    webhookUrl: e.N8N_WEBHOOK_URL || "",
    webhookSecret: e.N8N_WEBHOOK_SECRET || "",
  };
}

export function authSecret(): string {
  const s = process.env.AUTH_SECRET || "";
  if (s.length < 32) throw new Error("AUTH_SECRET is missing or shorter than 32 characters. Run `npm run db:setup`.");
  return s;
}
