import { logActivity } from "@/lib/activity";
import { getDb } from "@/lib/db";
import { adminRoute, readJson } from "@/lib/http";
import { resetSchema } from "@/lib/schemas";
import { resetDemo } from "@/lib/seed";

export const POST = adminRoute(async (req, admin) => {
  await readJson(req, resetSchema);
  resetDemo(getDb());
  logActivity("demo.reset", null, admin.email);
});
