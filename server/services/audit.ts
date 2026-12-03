import 'server-only'
import type { DbOrTx } from '@/server/db/client'
import { auditLogs } from '@/server/db/schema/system'

export type AuditEntry = {
  actorUserId: string | null
  action: string
  entityType: string
  entityId: string | number
  meta?: Record<string, unknown>
  ip?: string | null
}

/** Record an admin action. Pass the transaction so the log commits with the change. */
export async function audit(conn: DbOrTx, entry: AuditEntry) {
  await conn.insert(auditLogs).values({
    actorUserId: entry.actorUserId,
    action: entry.action,
    entityType: entry.entityType,
    entityId: String(entry.entityId),
    meta: entry.meta ?? null,
    ip: entry.ip ?? null,
  })
}
