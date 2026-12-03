import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '@/server/db/client'
import { orders } from '@/server/db/schema/orders'
import { notFound } from '@/server/lib/errors'
import { parseParams, route } from '@/server/lib/http'
import { RULES, clientIp, enforceRateLimit } from '@/server/lib/rate-limit'
import { ensurePaymentIntent } from '@/server/services/payments'

const params = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })

// POST /api/orders/track/:token/pay — (re)start card payment for an order that is awaiting payment.
// Returns the Stripe client secret, or null when there is nothing to pay.
export const POST = route(async (request, ctx: { params: Promise<{ token: string }> }) => {
  enforceRateLimit(RULES.trackOrder, clientIp(request.headers))
  const { token } = await parseParams(ctx.params, params)
  const [order] = await db().select({ id: orders.id, status: orders.status, paymentMethod: orders.paymentMethod }).from(orders).where(eq(orders.trackingToken, token)).limit(1)
  if (!order) throw notFound('Order')
  if (order.paymentMethod !== 'card' || order.status !== 'pending_payment') return { clientSecret: null, publishableKey: null }
  const { clientSecret } = await ensurePaymentIntent(order.id)
  return { clientSecret, publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? null }
})
