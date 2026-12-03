import { index, json, mysqlEnum, mysqlTable, smallint, uniqueIndex, varchar } from 'drizzle-orm/mysql-core'
import { createdAt, pk, timestamps, ts } from './columns'
import { users } from './auth'

/** Every provider webhook event, so each one is processed exactly once. */
export const webhookEvents = mysqlTable(
  'webhook_events',
  {
    id: pk(),
    provider: varchar('provider', { length: 20 }).notNull(),
    eventId: varchar('event_id', { length: 255 }).notNull(),
    type: varchar('type', { length: 100 }).notNull(),
    receivedAt: createdAt('received_at'),
    processedAt: ts('processed_at'),
    error: varchar('error', { length: 500 }),
  },
  (t) => [uniqueIndex('webhook_provider_event_uq').on(t.provider, t.eventId)],
)

export const EMAIL_TEMPLATES = [
  'order_confirmation',
  'order_accepted',
  'order_ready',
  'order_out_for_delivery',
  'order_cancelled',
  'order_refunded',
  'verify_email',
  'reset_password',
  'staff_invite',
] as const
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number]

/** Transactional outbox: emails are queued in the same flow and sent after the response. */
export const emailOutbox = mysqlTable(
  'email_outbox',
  {
    id: pk(),
    toEmail: varchar('to_email', { length: 255 }).notNull(),
    template: mysqlEnum('template', EMAIL_TEMPLATES).notNull(),
    payload: json('payload').$type<Record<string, unknown>>().notNull(),
    status: mysqlEnum('status', ['pending', 'sending', 'sent', 'failed']).notNull().default('pending'),
    attempts: smallint('attempts', { unsigned: true }).notNull().default(0),
    lastError: varchar('last_error', { length: 500 }),
    sendAfter: ts('send_after').notNull(),
    sentAt: ts('sent_at'),
    ...timestamps,
  },
  (t) => [index('outbox_status_send_after_idx').on(t.status, t.sendAfter)],
)

/** Who changed what in the admin. */
export const auditLogs = mysqlTable(
  'audit_logs',
  {
    id: pk(),
    actorUserId: varchar('actor_user_id', { length: 36 }).references(() => users.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 60 }).notNull(),
    entityType: varchar('entity_type', { length: 40 }).notNull(),
    entityId: varchar('entity_id', { length: 64 }).notNull(),
    meta: json('meta').$type<Record<string, unknown>>(),
    ip: varchar('ip', { length: 45 }),
    createdAt: createdAt('created_at'),
  },
  (t) => [index('audit_entity_idx').on(t.entityType, t.entityId), index('audit_created_idx').on(t.createdAt)],
)
