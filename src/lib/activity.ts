import { db, now } from "./db";

export async function logActivity(action: string, entityId: string | null, actor: string, metadata: Record<string, string | number | boolean | null> = {}) {
  await db.run("INSERT INTO activity (action, entity_id, actor, metadata, created_at) VALUES (?,?,?,?,?)", action, entityId, actor, JSON.stringify(metadata), now());
}
