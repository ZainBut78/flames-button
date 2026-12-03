import 'server-only'
import { and, eq, inArray } from 'drizzle-orm'
import Stripe from 'stripe'
import { db, isDuplicateKey } from '@/server/db/client'
import { orders, payments, type OrderPaymentStatus } from '@/server/db/schema/orders'
import { webhookEvents } from '@/server/db/schema/system'
import { env } from '@/server/lib/env'
import { AppError, notFound } from '@/server/lib/errors'
import { audit } from './audit'
import { enqueueEmail, kickOutbox } from './email/outbox'
import { insertHistory, loadOrderDetail, orderEmailPayload } from './order-views'

const g = globalThis as unknown as { __fbStripe?: Stripe }

export function cardPaymentsEnabled() {
  return !!env().STRIPE_SECRET_KEY
}

function stripe(): Stripe {
  const key = env().STRIPE_SECRET_KEY
  if (!key) throw new AppError('PAYMENT_UNAVAILABLE', 'Card payments are not available right now. Please choose cash.')
  return (g.__fbStripe ??= new Stripe(key, { maxNetworkRetries: 2, timeout: 15_000, appInfo: { name: 'Flames Burton' } }))
}

/**
 * Create (or re-fetch) the Stripe PaymentIntent for a card order and return
 * its client secret. Safe to call repeatedly: Stripe's idempotency key and
 * our unique provider_payment_id make it one intent per order.
 * Never called inside a DB transaction.
 */
export async function ensurePaymentIntent(orderId: number): Promise<{ clientSecret: string | null }> {
  const conn = db()
  const [order] = await conn
    .select({ id: orders.id, orderNumber: orders.orderNumber, totalPence: orders.totalPence, customerEmail: orders.customerEmail, status: orders.status, paymentMethod: orders.paymentMethod })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1)
  if (!order) throw notFound('Order')
  if (order.paymentMethod !== 'card') return { clientSecret: null }
  // Already paid / moved on — nothing to collect.
  if (order.status !== 'pending_payment') return { clientSecret: null }

  const [existing] = await conn
    .select({ id: payments.id, providerPaymentId: payments.providerPaymentId })
    .from(payments)
    .where(and(eq(payments.orderId, orderId), eq(payments.provider, 'stripe')))
    .limit(1)

  if (existing?.providerPaymentId) {
    const pi = await stripe().paymentIntents.retrieve(existing.providerPaymentId)
    return { clientSecret: pi.client_secret }
  }

  const pi = await stripe().paymentIntents.create(
    {
      amount: order.totalPence,
      currency: 'gbp',
      automatic_payment_methods: { enabled: true },
      receipt_email: order.customerEmail,
      description: `Flames Burton order ${order.orderNumber}`,
      metadata: { order_id: String(order.id), order_number: order.orderNumber },
    },
    { idempotencyKey: `order-${order.id}-payment-intent` },
  )

  try {
    if (existing) {
      await conn.update(payments).set({ providerPaymentId: pi.id }).where(eq(payments.id, existing.id))
    } else {
      await conn.insert(payments).values({ orderId, provider: 'stripe', providerPaymentId: pi.id, amountPence: order.totalPence, status: 'pending' })
    }
  } catch (err) {
    // A concurrent call already stored the same intent — fine.
    if (!isDuplicateKey(err)) throw err
  }
  await conn.update(orders).set({ paymentStatus: 'pending' }).where(and(eq(orders.id, orderId), eq(orders.paymentStatus, 'unpaid')))
  return { clientSecret: pi.client_secret }
}

/** Verify the signature on the RAW body. Throws on a bad signature. */
export function constructStripeEvent(rawBody: string, signature: string | null): Stripe.Event {
  const secret = env().STRIPE_WEBHOOK_SECRET
  if (!secret) throw new AppError('PAYMENT_UNAVAILABLE', 'Stripe webhook secret is not configured')
  if (!signature) throw new AppError('VALIDATION', 'Missing Stripe-Signature header')
  try {
    return stripe().webhooks.constructEvent(rawBody, signature, secret)
  } catch {
    throw new AppError('VALIDATION', 'Invalid Stripe signature')
  }
}

/**
 * Process a verified Stripe event exactly once. Returns 'duplicate' for an
 * event we've already handled (Stripe retries are normal).
 */
export async function handleStripeEvent(event: Stripe.Event): Promise<'processed' | 'duplicate' | 'ignored'> {
  const conn = db()
  try {
    await conn.insert(webhookEvents).values({ provider: 'stripe', eventId: event.id, type: event.type })
  } catch (err) {
    if (!isDuplicateKey(err)) throw err
    const [prev] = await conn
      .select({ processedAt: webhookEvents.processedAt })
      .from(webhookEvents)
      .where(and(eq(webhookEvents.provider, 'stripe'), eq(webhookEvents.eventId, event.id)))
      .limit(1)
    if (prev?.processedAt) return 'duplicate'
    // seen before but failed last time → process again
  }

  const markDone = (error: string | null) =>
    conn
      .update(webhookEvents)
      .set(error ? { error: error.slice(0, 500) } : { processedAt: new Date(), error: null })
      .where(and(eq(webhookEvents.provider, 'stripe'), eq(webhookEvents.eventId, event.id)))

  try {
    let outcome: 'processed' | 'ignored' = 'processed'
    switch (event.type) {
      case 'payment_intent.succeeded':
        outcome = await onPaymentSucceeded(event.data.object)
        break
      case 'payment_intent.payment_failed':
        outcome = await onPaymentFailed(event.data.object)
        break
      case 'charge.refunded':
        outcome = await onChargeRefunded(event.data.object)
        break
      default:
        outcome = 'ignored'
    }
    await markDone(null)
    kickOutbox()
    return outcome
  } catch (err) {
    await markDone(String((err as Error)?.message ?? err)).catch(() => {})
    throw err
  }
}

async function onPaymentSucceeded(pi: Stripe.PaymentIntent): Promise<'processed' | 'ignored'> {
  return db().transaction(async (tx) => {
    const [pay] = await tx.select().from(payments).where(eq(payments.providerPaymentId, pi.id)).limit(1).for('update')
    if (!pay) {
      console.warn(`[stripe] succeeded for unknown PaymentIntent ${pi.id}`)
      return 'ignored'
    }
    const [order] = await tx.select().from(orders).where(eq(orders.id, pay.orderId)).limit(1).for('update')
    if (!order) return 'ignored'

    // Never mark paid unless Stripe collected exactly what we charged.
    if (pi.amount_received !== order.totalPence || pi.currency !== 'gbp') {
      await tx
        .update(payments)
        .set({ status: 'failed', failureReason: `Amount mismatch: received ${pi.amount_received} ${pi.currency}, expected ${order.totalPence} gbp` })
        .where(eq(payments.id, pay.id))
      console.error(`[stripe] AMOUNT MISMATCH order=${order.orderNumber} pi=${pi.id}`)
      return 'processed'
    }

    await tx.update(payments).set({ status: 'succeeded', failureReason: null }).where(eq(payments.id, pay.id))

    if (order.status === 'pending_payment' || order.status === 'expired') {
      const now = new Date()
      await tx.update(orders).set({ status: 'placed', paymentStatus: 'paid', placedAt: now }).where(eq(orders.id, order.id))
      await insertHistory(tx, { orderId: order.id, from: order.status, to: 'placed', byUserId: null, note: 'Card payment received' })
      const detail = await loadOrderDetail(tx, eq(orders.id, order.id))
      if (detail) await enqueueEmail(tx, { to: detail.customerEmail, template: 'order_confirmation', payload: orderEmailPayload(detail) })
    } else {
      await tx.update(orders).set({ paymentStatus: 'paid' }).where(eq(orders.id, order.id))
    }
    return 'processed'
  })
}

async function onPaymentFailed(pi: Stripe.PaymentIntent): Promise<'processed' | 'ignored'> {
  const conn = db()
  const [pay] = await conn.select({ id: payments.id, orderId: payments.orderId }).from(payments).where(eq(payments.providerPaymentId, pi.id)).limit(1)
  if (!pay) return 'ignored'
  const reason = pi.last_payment_error?.message?.slice(0, 255) ?? 'Payment failed'
  await conn.update(payments).set({ status: 'failed', failureReason: reason }).where(eq(payments.id, pay.id))
  // The order stays pending_payment: the customer can retry with another card.
  await conn
    .update(orders)
    .set({ paymentStatus: 'failed' })
    .where(and(eq(orders.id, pay.orderId), inArray(orders.paymentStatus, ['unpaid', 'pending', 'failed'])))
  return 'processed'
}

function refundStatuses(amount: number, refunded: number) {
  const full = refunded >= amount
  return {
    payment: full ? ('refunded' as const) : ('partially_refunded' as const),
    order: (full ? 'refunded' : 'partially_refunded') as OrderPaymentStatus,
  }
}

async function onChargeRefunded(charge: Stripe.Charge): Promise<'processed' | 'ignored'> {
  const piId = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id
  if (!piId) return 'ignored'
  return db().transaction(async (tx) => {
    const [pay] = await tx.select().from(payments).where(eq(payments.providerPaymentId, piId)).limit(1).for('update')
    if (!pay) return 'ignored'
    const refunded = Math.min(charge.amount_refunded, pay.amountPence)
    if (refunded <= pay.refundedPence) return 'processed' // we already recorded it (admin refund path)
    const s = refundStatuses(pay.amountPence, refunded)
    await tx.update(payments).set({ refundedPence: refunded, status: s.payment }).where(eq(payments.id, pay.id))
    await tx.update(orders).set({ paymentStatus: s.order }).where(eq(orders.id, pay.orderId))
    const detail = await loadOrderDetail(tx, eq(orders.id, pay.orderId))
    if (detail) {
      await enqueueEmail(tx, {
        to: detail.customerEmail,
        template: 'order_refunded',
        payload: orderEmailPayload(detail, { refundedPence: refunded - pay.refundedPence }),
      })
    }
    return 'processed'
  })
}

/**
 * Refund a card order (full when `amountPence` is omitted). The idempotency
 * key is derived from the current refunded amount, so a double-click can't
 * refund twice. The DB is updated optimistically; the charge.refunded
 * webhook confirms the same absolute amount later.
 */
export async function refundOrder(opts: { orderId: number; amountPence?: number; reason: string; actorUserId: string | null; ip?: string | null }) {
  const conn = db()
  const [pay] = await conn
    .select()
    .from(payments)
    .where(and(eq(payments.orderId, opts.orderId), eq(payments.provider, 'stripe'), inArray(payments.status, ['succeeded', 'partially_refunded'])))
    .limit(1)
  if (!pay?.providerPaymentId) return { refundedPence: 0 }

  const remaining = pay.amountPence - pay.refundedPence
  const amount = opts.amountPence ?? remaining
  if (!Number.isInteger(amount) || amount <= 0 || amount > remaining) {
    throw new AppError('VALIDATION', `Refund must be between 1 and ${remaining} pence`)
  }

  await stripe().refunds.create(
    { payment_intent: pay.providerPaymentId, amount, reason: 'requested_by_customer', metadata: { order_id: String(opts.orderId), note: opts.reason.slice(0, 200) } },
    { idempotencyKey: `refund-${pay.id}-${pay.refundedPence}-${amount}` },
  )

  await conn.transaction(async (tx) => {
    const refunded = pay.refundedPence + amount
    const s = refundStatuses(pay.amountPence, refunded)
    await tx.update(payments).set({ refundedPence: refunded, status: s.payment }).where(eq(payments.id, pay.id))
    await tx.update(orders).set({ paymentStatus: s.order }).where(eq(orders.id, opts.orderId))
    await audit(tx, {
      actorUserId: opts.actorUserId,
      action: 'order.refund',
      entityType: 'order',
      entityId: opts.orderId,
      meta: { amountPence: amount, reason: opts.reason },
      ip: opts.ip,
    })
    const detail = await loadOrderDetail(tx, eq(orders.id, opts.orderId))
    if (detail) await enqueueEmail(tx, { to: detail.customerEmail, template: 'order_refunded', payload: orderEmailPayload(detail, { refundedPence: amount }) })
  })
  kickOutbox()
  return { refundedPence: amount }
}

/** Best effort: stop an abandoned card payment from being completed later. */
export async function cancelPaymentIntent(orderId: number) {
  if (!cardPaymentsEnabled()) return
  const [pay] = await db()
    .select({ id: payments.id, providerPaymentId: payments.providerPaymentId })
    .from(payments)
    .where(and(eq(payments.orderId, orderId), eq(payments.provider, 'stripe'), eq(payments.status, 'pending')))
    .limit(1)
  if (!pay?.providerPaymentId) return
  try {
    await stripe().paymentIntents.cancel(pay.providerPaymentId)
    await db().update(payments).set({ status: 'failed', failureReason: 'Expired before payment' }).where(eq(payments.id, pay.id))
  } catch (err) {
    console.warn(`[stripe] could not cancel PaymentIntent for order ${orderId}`, (err as Error).message)
  }
}
