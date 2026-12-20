import { getDb } from "@/lib/db";
import { route } from "@/lib/http";

export const GET = route(() => {
  getDb().prepare("SELECT 1").get();
  return { status: "ok" };
});
