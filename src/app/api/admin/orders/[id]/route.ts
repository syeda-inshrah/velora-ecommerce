import { after } from "next/server";
import { adminRoute, readJson } from "@/lib/http";
import { changeStatus } from "@/lib/orders";
import { deliver } from "@/lib/outbox";
import { statusSchema } from "@/lib/schemas";

export const PATCH = adminRoute(async (req, admin, { id }) => {
  const b = await readJson(req, statusSchema);
  const r = await changeStatus(id!, b.to, b.from, admin.email);
  if (r.messageIds.length) after(() => deliver(r.messageIds));
});
