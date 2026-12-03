import 'server-only'
import { timingSafeEqual } from 'node:crypto'
import { env } from './env'
import { AppError } from './errors'

/** Cron endpoints require `Authorization: Bearer $CRON_SECRET`. */
export function assertCron(request: Request) {
  const secret = env().CRON_SECRET
  if (!secret) throw new AppError('FORBIDDEN', 'CRON_SECRET is not configured')
  const header = request.headers.get('authorization') ?? ''
  const given = Buffer.from(header.replace(/^Bearer\s+/i, ''))
  const expected = Buffer.from(secret)
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new AppError('UNAUTHENTICATED', 'Invalid cron secret')
  }
}
