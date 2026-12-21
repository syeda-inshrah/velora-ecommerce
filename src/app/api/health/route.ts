import { db } from "@/lib/db";
import { route } from "@/lib/http";

export const GET = route(async () => {
  await db.value("SELECT 1 FROM products LIMIT 1");
  return { status: "ok" };
});
