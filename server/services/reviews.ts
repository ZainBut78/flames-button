import 'server-only'
import { createHash } from 'node:crypto'
import { and, avg, count, desc, eq, gte, inArray, isNull, lt, type SQL } from 'drizzle-orm'
import { revalidateTag } from 'next/cache'
import { db, type DbOrTx } from '@/server/db/client'
import { products } from '@/server/db/schema/menu'
import { productReviews } from '@/server/db/schema/reviews'
import type { CurrentUser } from '@/server/auth/session'
import { env, showDemoReviews } from '@/server/lib/env'
import { conflict, notFound } from '@/server/lib/errors'
import { audit } from './audit'

export type RatingSummary = { avg: number; count: number }

/** Demo ratings are a local preview aid only — never counted or shown on a real deployment. */
const visible = (): SQL => (showDemoReviews() ? eq(productReviews.isHidden, false) : and(eq(productReviews.isHidden, false), eq(productReviews.isDemo, false))!)

const hashIp = (ip: string) => createHash('sha256').update(`${env().BETTER_AUTH_SECRET}:${ip}`).digest('hex')

/** Average + count per product, one GROUP BY for the whole menu. */
export async function ratingsByProduct(conn: DbOrTx, productIds: number[]): Promise<Map<number, RatingSummary>> {
  const out = new Map<number, RatingSummary>()
  if (productIds.length === 0) return out
  const rows = await conn
    .select({ productId: productReviews.productId, avg: avg(productReviews.rating), count: count() })
    .from(productReviews)
    .where(and(inArray(productReviews.productId, productIds), visible()))
    .groupBy(productReviews.productId)
  for (const r of rows) out.set(r.productId, { avg: Math.round(Number(r.avg) * 10) / 10, count: r.count })
  return out
}

/** Summary, star distribution and the latest reviews for one product. */
export async function getProductReviews(productId: number, limit = 12) {
  const [product] = await db().select({ id: products.id, name: products.name }).from(products).where(and(eq(products.id, productId), isNull(products.deletedAt)))
  if (!product) throw notFound('Product')
  const [dist, latest] = await Promise.all([
    db()
      .select({ rating: productReviews.rating, n: count() })
      .from(productReviews)
      .where(and(eq(productReviews.productId, productId), visible()))
      .groupBy(productReviews.rating),
    db()
      .select({ id: productReviews.id, rating: productReviews.rating, comment: productReviews.comment, authorName: productReviews.authorName, isDemo: productReviews.isDemo, createdAt: productReviews.createdAt })
      .from(productReviews)
      .where(and(eq(productReviews.productId, productId), visible()))
      .orderBy(desc(productReviews.id))
      .limit(limit),
  ])
  const distribution = [5, 4, 3, 2, 1].map((stars) => ({ stars, count: dist.find((d) => d.rating === stars)?.n ?? 0 }))
  const total = distribution.reduce((s, d) => s + d.count, 0)
  const sum = distribution.reduce((s, d) => s + d.stars * d.count, 0)
  return {
    product,
    summary: { avg: total ? Math.round((sum / total) * 10) / 10 : 0, count: total },
    distribution,
    reviews: latest.map((r) => ({ ...r, isDemo: r.isDemo || undefined })),
  }
}

export async function createReview(input: { productId: number; rating: number; comment?: string | null; name?: string | null }, ctx: { user: CurrentUser | null; ip: string }) {
  const [product] = await db().select({ id: products.id }).from(products).where(and(eq(products.id, input.productId), isNull(products.deletedAt), eq(products.isActive, true)))
  if (!product) throw notFound('Product')

  // One rating per item per device/person per day.
  const ipHash = hashIp(ctx.ip)
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const [dupe] = await db()
    .select({ id: productReviews.id })
    .from(productReviews)
    .where(
      and(
        eq(productReviews.productId, input.productId),
        ctx.user ? eq(productReviews.userId, ctx.user.id) : eq(productReviews.ipHash, ipHash),
        gte(productReviews.createdAt, since),
        eq(productReviews.isDemo, false),
      ),
    )
    .limit(1)
  if (dupe) throw conflict("You've already rated this item today — thank you!")

  const name = (input.name?.trim() || ctx.user?.name?.split(' ')[0] || 'Guest').replace(/[\u0000-\u001f]/g, '').slice(0, 60)
  const comment = input.comment?.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 500) || null
  await db().insert(productReviews).values({ productId: input.productId, rating: input.rating, comment, authorName: name, userId: ctx.user?.id ?? null, ipHash })

  // Menu shows averages; refresh it in the background.
  revalidateTag('menu', 'max')
  const summary = (await ratingsByProduct(db(), [input.productId])).get(input.productId) ?? { avg: input.rating, count: 1 }
  return { rating: summary }
}

// ── Admin moderation ───────────────────────────────────────────────────

export async function listReviewsAdmin(q: { productId?: number; hidden?: boolean; cursor?: number; limit: number }) {
  const rows = await db()
    .select({
      id: productReviews.id,
      productId: productReviews.productId,
      productName: products.name,
      rating: productReviews.rating,
      comment: productReviews.comment,
      authorName: productReviews.authorName,
      isDemo: productReviews.isDemo,
      isHidden: productReviews.isHidden,
      createdAt: productReviews.createdAt,
    })
    .from(productReviews)
    .innerJoin(products, eq(products.id, productReviews.productId))
    .where(
      and(
        q.productId ? eq(productReviews.productId, q.productId) : undefined,
        q.hidden === undefined ? undefined : eq(productReviews.isHidden, q.hidden),
        q.cursor ? lt(productReviews.id, q.cursor) : undefined,
      ),
    )
    .orderBy(desc(productReviews.id))
    .limit(q.limit + 1)
  const hasMore = rows.length > q.limit
  const page = rows.slice(0, q.limit)
  return { reviews: page, nextCursor: hasMore ? page[page.length - 1].id : null }
}

export async function setReviewHidden(id: number, hidden: boolean, m: { actor: CurrentUser; ip: string | null }) {
  const result = await db().update(productReviews).set({ isHidden: hidden }).where(eq(productReviews.id, id))
  const header = (Array.isArray(result) ? result[0] : result) as { affectedRows?: number }
  if (!header?.affectedRows) throw notFound('Review')
  await audit(db(), { actorUserId: m.actor.id, action: hidden ? 'review.hide' : 'review.unhide', entityType: 'review', entityId: id, ip: m.ip })
  revalidateTag('menu', 'max')
  return { id, hidden }
}
