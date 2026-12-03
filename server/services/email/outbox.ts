import 'server-only'
import { and, asc, eq, inArray, lt, lte, or } from 'drizzle-orm'
import { after } from 'next/server'
import { db, type DbOrTx } from '@/server/db/client'
import { emailOutbox, type EmailTemplate } from '@/server/db/schema/system'
import { sendMail } from './mailer'
import { renderEmail } from './templates'

const MAX_ATTEMPTS = 5
const BATCH = 20
/** A row stuck in "sending" this long (process crashed mid-send) is retried. */
const STALE_SENDING_MS = 10 * 60_000

/**
 * Queue an email. Pass the transaction handle when the email belongs to a
 * DB change, so both commit (or roll back) together.
 */
export async function enqueueEmail(
  conn: DbOrTx,
  email: { to: string; template: EmailTemplate; payload: Record<string, unknown>; sendAfter?: Date },
) {
  await conn.insert(emailOutbox).values({
    toEmail: email.to,
    template: email.template,
    payload: email.payload,
    sendAfter: email.sendAfter ?? new Date(),
  })
}

/**
 * Process the outbox after the current response has been sent. Outside a
 * request (scripts) it runs immediately. Failures are left for the cron.
 */
export function kickOutbox() {
  const run = () => processOutbox().catch((err) => console.error('[email] outbox run failed', err))
  try {
    after(run)
  } catch {
    void run()
  }
}

/** Claim up to BATCH due emails (SKIP LOCKED, so concurrent runs never double-send), then send them. */
export async function processOutbox(): Promise<{ sent: number; failed: number }> {
  const now = new Date()
  const staleCutoff = new Date(now.getTime() - STALE_SENDING_MS)

  const claimed = await db().transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(emailOutbox)
      .where(
        or(
          and(eq(emailOutbox.status, 'pending'), lte(emailOutbox.sendAfter, now)),
          and(eq(emailOutbox.status, 'sending'), lt(emailOutbox.updatedAt, staleCutoff)),
        ),
      )
      .orderBy(asc(emailOutbox.id))
      .limit(BATCH)
      .for('update', { skipLocked: true })
    if (rows.length) {
      await tx
        .update(emailOutbox)
        .set({ status: 'sending' })
        .where(inArray(emailOutbox.id, rows.map((r) => r.id)))
    }
    return rows
  })

  let sent = 0
  let failed = 0
  for (const row of claimed) {
    try {
      await sendMail(row.toEmail, renderEmail(row.template, row.payload))
      await db().update(emailOutbox).set({ status: 'sent', sentAt: new Date(), lastError: null }).where(eq(emailOutbox.id, row.id))
      sent++
    } catch (err) {
      const attempts = row.attempts + 1
      const giveUp = attempts >= MAX_ATTEMPTS
      // Exponential backoff: 1, 2, 4, 8 minutes.
      const retryAt = new Date(Date.now() + 2 ** (attempts - 1) * 60_000)
      await db()
        .update(emailOutbox)
        .set({
          status: giveUp ? 'failed' : 'pending',
          attempts,
          sendAfter: retryAt,
          lastError: String((err as Error)?.message ?? err).slice(0, 500),
        })
        .where(eq(emailOutbox.id, row.id))
      failed++
      console.error(`[email] send failed id=${row.id} attempt=${attempts}${giveUp ? ' (giving up)' : ''}`)
    }
  }
  return { sent, failed }
}
