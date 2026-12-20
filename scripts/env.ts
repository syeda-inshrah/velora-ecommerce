import fs from "node:fs";

/** Scripts read the same .env.local as Next. Values already in the environment win. */
export function loadEnv() {
  if (!fs.existsSync(".env.local")) return;
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) process.env[m[1]!] ??= m[2]!.trim();
  }
}
