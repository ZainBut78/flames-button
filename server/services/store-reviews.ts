import 'server-only'
import { createHash } from 'node:crypto'
import { and, count, desc, eq, gte, lt, type SQL } from 'drizzle-orm'
import { cacheLife, cacheTag, revalidateTag } from 'next/cache'
import { db } from '@/server/db/client'
import { storeReviews } from '@/server/db/schema/reviews'
import type { CurrentUser } from '@/server/auth/session'
import { env, showDemoReviews } from '@/server/lib/env'
import { AppError, conflict, notFound } from '@/server/lib/errors'
import { audit } from './audit'

/** Public = approved, and never a development sample on a real deployment. */
const publicFilter = (): SQL => and(eq(storeReviews.status, 'published'), showDemoReviews() ? undefined : eq(storeReviews.isDemo, false))!

const hashIp = (ip: string) => createHash('sha256').update(`${env().BETTER_AUTH_SECRET}:${ip}`).digest('hex')

export type StoreReview = { id: number; authorName: string; rating: number; comment: string; source: 'website' | 'google' | 'foodhub'; createdAt: Date }

/** Reviews page data: average, star counts and the newest reviews. Cached; an approval refreshes it at once. */
export async function getStoreReviews(limit = 30) {
  'use cache'
  cacheTag('store-reviews')
  cacheLife('minutes')
  const [dist, latest] = await Promise.all([
    db().select({ rating: storeReviews.rating, n: count() }).from(storeReviews).where(publicFilter()).groupBy(storeReviews.rating),
    db()
      .select({ id: storeReviews.id, authorName: storeReviews.authorName, rating: storeReviews.rating, comment: storeReviews.comment, source: storeReviews.source, createdAt: storeReviews.createdAt })
      .from(storeReviews)
      .where(publicFilter())
      .orderBy(desc(storeReviews.id))
      .limit(limit),
  ])
  const distribution = [5, 4, 3, 2, 1].map((stars) => ({ stars, count: dist.find((d) => d.rating === stars)?.n ?? 0 }))
  const total = distribution.reduce((s, d) => s + d.count, 0)
  const sum = distribution.reduce((s, d) => s + d.stars * d.count, 0)
  return { summary: { avg: total ? Math.round((sum / total) * 10) / 10 : 0, count: total }, distribution, reviews: latest as StoreReview[] }
}

export async function createStoreReview(input: { name: string; rating: number; comment: string }, ip: string) {
  const comment = input.comment.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim()
  if (/(https?:\/\/|www\.|\.com\b|\.co\.uk\b)/i.test(comment)) {
    throw new AppError('VALIDATION', 'Please leave web links out of your review.', { fields: { comment: ['Please leave web links out of your review.'] } })
  }
  const ipHash = hashIp(ip)
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const [{ n }] = await db().select({ n: count() }).from(storeReviews).where(and(eq(storeReviews.ipHash, ipHash), gte(storeReviews.createdAt, since)))
  if (n >= 2) throw conflict("Thanks — you've already sent reviews today. Please try again tomorrow.")
  await db()
    .insert(storeReviews)
    .values({ authorName: input.name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60), rating: input.rating, comment: comment.slice(0, 1000), source: 'website', status: 'pending', ipHash })
}

// ── Admin moderation ───────────────────────────────────────────────────

export async function listStoreReviewsAdmin(q: { status?: 'pending' | 'published' | 'hidden'; cursor?: number; limit: number }) {
  const rows = await db()
    .select()
    .from(storeReviews)
    .where(and(q.status ? eq(storeReviews.status, q.status) : undefined, q.cursor ? lt(storeReviews.id, q.cursor) : undefined))
    .orderBy(desc(storeReviews.id))
    .limit(q.limit + 1)
  const hasMore = rows.length > q.limit
  const page = rows.slice(0, q.limit).map(({ ipHash: _ip, ...r }) => r)
  const [{ pending }] = await db().select({ pending: count() }).from(storeReviews).where(eq(storeReviews.status, 'pending'))
  return { reviews: page, nextCursor: hasMore ? page[page.length - 1].id : null, pendingCount: pending }
}

export async function setStoreReviewStatus(id: number, status: 'published' | 'hidden', m: { actor: CurrentUser; ip: string | null }) {
  const result = await db().update(storeReviews).set({ status }).where(eq(storeReviews.id, id))
  const header = (Array.isArray(result) ? result[0] : result) as { affectedRows?: number }
  if (!header?.affectedRows) throw notFound('Review')
  await audit(db(), { actorUserId: m.actor.id, action: status === 'published' ? 'store_review.approve' : 'store_review.hide', entityType: 'store_review', entityId: id, ip: m.ip })
  revalidateTag('store-reviews', { expire: 0 })
  return { id, status }
}
