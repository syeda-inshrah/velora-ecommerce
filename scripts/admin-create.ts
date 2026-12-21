import { randomBytes } from "node:crypto";
import { loadEnv } from "./env";

// Usage: npm run admin:create [-- email]. Set ADMIN_PASSWORD to choose the password; otherwise one is generated.
loadEnv();
void (async () => {
  const { createAdmin } = await import("../src/lib/auth");
  const email = process.argv[2] ?? "admin@velora.example";
  const password = process.env.ADMIN_PASSWORD || randomBytes(12).toString("base64url");
  await createAdmin(email, password);
  console.log(`Admin account: ${email}`);
  console.log(process.env.ADMIN_PASSWORD ? "Password: the value of ADMIN_PASSWORD" : `Password: ${password}\nIt is shown once and stored only as a hash. Run this again to replace it.`);
})();
