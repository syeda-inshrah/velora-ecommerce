import { getDb, now } from "./db";

export function logActivity(action: string, entityId: string | null, actor: string, metadata: Record<string, string | number | boolean | null> = {}) {
  getDb().prepare("INSERT INTO activity (action, entity_id, actor, metadata, created_at) VALUES (?,?,?,?,?)").run(action, entityId, actor, JSON.stringify(metadata), now());
}
