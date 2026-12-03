import 'server-only'
import { and, desc, eq, like, lt } from 'drizzle-orm'
import type { z } from 'zod'
import { db } from '@/server/db/client'
import { emailOutbox } from '@/server/db/schema/system'
import type { CurrentUser } from '@/server/auth/session'
import { conflict, notFound } from '@/server/lib/errors'
import type * as v from '@/server/validation/admin'
import { audit } from './audit'
import { kickOutbox } from './email/outbox'

/** Outbox list for support ("customer says they never got the email"). Payload is not exposed (may hold reset links). */
export async function listEmails(q: z.output<typeof v.emailsQuery>) {
  const rows = await db()
    .select({
      id: emailOutbox.id,
      toEmail: emailOutbox.toEmail,
      template: emailOutbox.template,
      status: emailOutbox.status,
      attempts: emailOutbox.attempts,
      lastError: emailOutbox.lastError,
      sendAfter: emailOutbox.sendAfter,
      sentAt: emailOutbox.sentAt,
      createdAt: emailOutbox.createdAt,
    })
    .from(emailOutbox)
    .where(
      and(
        q.status ? eq(emailOutbox.status, q.status) : undefined,
        q.to ? like(emailOutbox.toEmail, `${q.to.toLowerCase().replace(/[\\%_]/g, (c) => `\\${c}`)}%`) : undefined,
        q.cursor ? lt(emailOutbox.id, q.cursor) : undefined,
      ),
    )
    .orderBy(desc(emailOutbox.id))
    .limit(q.limit + 1)
  const hasMore = rows.length > q.limit
  const page = rows.slice(0, q.limit)
  return { emails: page, nextCursor: hasMore ? page[page.length - 1].id : null }
}

/** Put a failed email back in the queue. Auth emails (reset/verify/invite) can't be retried: their links expire — send a new one. */
export async function retryEmail(id: number, m: { actor: CurrentUser; ip: string | null }) {
  const [row] = await db().select({ id: emailOutbox.id, status: emailOutbox.status, template: emailOutbox.template }).from(emailOutbox).where(eq(emailOutbox.id, id))
  if (!row) throw notFound('Email')
  if (row.status !== 'failed') throw conflict(`Only failed emails can be retried (this one is ${row.status})`)
  if (['reset_password', 'verify_email', 'staff_invite'].includes(row.template)) throw conflict('This link has probably expired — send a new one from the user page instead')
  await db().update(emailOutbox).set({ status: 'pending', attempts: 0, sendAfter: new Date(), lastError: null }).where(eq(emailOutbox.id, id))
  await audit(db(), { actorUserId: m.actor.id, action: 'email.retry', entityType: 'email', entityId: id, ip: m.ip })
  kickOutbox()
  return { id, status: 'pending' as const }
}
