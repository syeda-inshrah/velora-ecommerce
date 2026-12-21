import { setHandoffState } from "@/lib/admin";
import { adminRoute, readJson } from "@/lib/http";
import { handoffStateSchema } from "@/lib/schemas";

export const PATCH = adminRoute(async (req, admin, { id }) => await setHandoffState(id!, (await readJson(req, handoffStateSchema)).state, admin.email));
