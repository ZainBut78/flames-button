import 'server-only'
import { and, asc, desc, eq, gt, gte, inArray, like, lt, lte, or, type SQL } from 'drizzle-orm'
import { db, affectedRows, isDuplicateKey, type DbOrTx } from '@/server/db/client'
import { orderItemModifiers, orderItems, orders, payments, type OrderStatus } from '@/server/db/schema/orders'
import type { CurrentUser } from '@/server/auth/session'
import { accessibleBranchIds, requireBranchAccess } from '@/server/auth/session'
import { AppError, conflict, forbidden, notFound } from '@/server/lib/errors'
import { newOrderNumber, newTrackingToken } from '@/server/lib/ids'
import { parsePostcode } from '@/server/lib/postcode'
import { addMinutes } from '@/server/lib/time'
import type { PlaceOrderInput, QuoteInput } from '@/server/validation/checkout'
import { isBranchOpen, loadBranch } from './branches'
import { resolveDeliveryZone } from './delivery'
import { enqueueEmail, kickOutbox } from './email/outbox'
import type { EmailTemplate } from '@/server/db/schema/system'
import { loadCatalog } from './menu'
import { checkTransition, STATUS_TIMESTAMP, ACTIVE_STATUSES } from './order-state'
import { insertHistory, loadOrderDetail, orderEmailPayload, toCustomerOrder, toStaffOrder, trackingUrl } from './order-views'
import { cancelPaymentIntent, cardPaymentsEnabled, ensurePaymentIntent, refundOrder } from './payments'
import { priceCart } from './pricing'

const MAX_SCHEDULE_DAYS = 7
const PENDING_PAYMENT_TTL_MIN = 30

// ─────────────────────────────────────────────────────────────────────────
// Checkout preparation (shared by quote + place order). Writes nothing.
// ─────────────────────────────────────────────────────────────────────────

async function prepareCheckout(conn: DbOrTx, input: QuoteInput, postcodeInput: string | undefined, now: Date) {
  const branch = await loadBranch(conn, { id: input.branchId }, now)
  if (!branch || !branch.isActive) throw notFound('Branch')
  if (!branch.acceptingOrders) throw new AppError('STORE_CLOSED', `${branch.name} isn't taking orders right now. Please try again shortly.`)
  if (input.fulfilment === 'delivery' && !branch.acceptsDelivery) throw new AppError('FULFILMENT_UNAVAILABLE', `${branch.name} doesn't offer delivery`)
  if (input.fulfilment === 'collection' && !branch.acceptsCollection) throw new AppError('FULFILMENT_UNAVAILABLE', `${branch.name} doesn't offer collection`)

  const earliest = addMinutes(now, branch.prepTimeMinutes)
  let scheduledFor: Date | null = null
  if (input.scheduledFor) {
    scheduledFor = new Date(input.scheduledFor)
    if (scheduledFor < earliest) throw new AppError('VALIDATION', 'Scheduled time is too soon', { fields: { scheduledFor: [`Choose a time at least ${branch.prepTimeMinutes} minutes from now`] } })
    if (scheduledFor > addMinutes(now, MAX_SCHEDULE_DAYS * 24 * 60)) throw new AppError('VALIDATION', 'Scheduled time is too far ahead', { fields: { scheduledFor: [`Orders can be scheduled up to ${MAX_SCHEDULE_DAYS} days ahead`] } })
  }
  const at = scheduledFor ?? now
  if (!isBranchOpen(branch, at)) {
    throw new AppError('STORE_CLOSED', scheduledFor ? `${branch.name} is closed at the chosen time` : `${branch.name} is closed right now`)
  }

  let zone = null
  let postcode = null
  if (input.fulfilment === 'delivery') {
    postcode = parsePostcode(postcodeInput ?? '')
    if (!postcode) throw new AppError('VALIDATION', 'Enter a valid UK postcode', { fields: { postcode: ['Enter a valid UK postcode'] } })
    zone = await resolveDeliveryZone(conn, branch.id, postcode)
    if (!zone) throw new AppError('OUT_OF_AREA', `Sorry, ${branch.name} doesn't deliver to ${postcode.normalised} yet`)
  }

  const catalog = await loadCatalog(conn, branch.id, input.items.map((i) => i.productId))
  const priced = priceCart(input.items, catalog, zone)
  if (!priced.ok) throw new AppError('CART_INVALID', 'Some items in your bag need attention', { details: { issues: priced.issues } })

  const estimatedReadyAt = scheduledFor ?? earliest
  const etaMinutes = Math.round((estimatedReadyAt.getTime() - now.getTime()) / 60_000) + (zone?.etaMinutes ?? 0)
  return { branch, zone, postcode, cart: priced.cart, scheduledFor, estimatedReadyAt, etaMinutes }
}

/** Authoritative prices for the cart UI. */
export async function quote(input: QuoteInput) {
  const p = await prepareCheckout(db(), input, input.postcode, new Date())
  return {
    branch: { id: p.branch.id, name: p.branch.name },
    fulfilment: input.fulfilment,
    postcode: p.postcode?.normalised ?? null,
    lines: p.cart.lines,
    subtotalPence: p.cart.subtotalPence,
    deliveryFeePence: p.cart.deliveryFeePence,
    discountPence: p.cart.discountPence,
    totalPence: p.cart.totalPence,
    minOrderPence: p.cart.minOrderPence,
    meetsMinimum: p.cart.meetsMinimum,
    estimatedReadyAt: p.estimatedReadyAt,
    etaMinutes: p.etaMinutes,
    cardPaymentsEnabled: cardPaymentsEnabled(),
  }
}

// ─────────────────────────────────────────────────────────────────────────
// Place order
// ─────────────────────────────────────────────────────────────────────────

export type PlacedOrder = {
  orderNumber: string
  status: OrderStatus
  paymentMethod: 'card' | 'cash'
  totalPence: number
  trackingUrl: string
  /** Stripe client secret — present only while a card order awaits payment. */
  clientSecret: string | null
}

async function resultFor(orderId: number): Promise<PlacedOrder> {
  const [o] = await db()
    .select({ id: orders.id, orderNumber: orders.orderNumber, status: orders.status, paymentMethod: orders.paymentMethod, totalPence: orders.totalPence, trackingToken: orders.trackingToken })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1)
  const clientSecret = o.paymentMethod === 'card' && o.status === 'pending_payment' ? (await ensurePaymentIntent(o.id)).clientSecret : null
  return { orderNumber: o.orderNumber, status: o.status, paymentMethod: o.paymentMethod, totalPence: o.totalPence, trackingUrl: trackingUrl(o.trackingToken), clientSecret }
}

async function findByIdempotencyKey(key: string, user: CurrentUser | null, email: string) {
  const [existing] = await db()
    .select({ id: orders.id, userId: orders.userId, customerEmail: orders.customerEmail })
    .from(orders)
    .where(eq(orders.idempotencyKey, key))
    .limit(1)
  if (!existing) return null
  // A replayed key must come from the same customer.
  const same = user ? existing.userId === user.id : existing.userId === null && existing.customerEmail === email
  if (!same) throw conflict('This checkout was already used. Please refresh and try again.')
  return existing.id
}

export async function placeOrder(input: PlaceOrderInput, user: CurrentUser | null): Promise<PlacedOrder> {
  // 1. Retry of an earlier attempt → return the same order.
  const replay = await findByIdempotencyKey(input.idempotencyKey, user, input.customer.email)
  if (replay) return resultFor(replay)

  if (input.paymentMethod === 'card' && !cardPaymentsEnabled()) {
    throw new AppError('PAYMENT_UNAVAILABLE', 'Card payments are not available right now. Please choose cash.')
  }

  // 2–5. Validate branch, hours, zone, items, modifiers; price on the server.
  const now = new Date()
  const p = await prepareCheckout(db(), input, input.address?.postcode, now)
  if (!p.cart.meetsMinimum) {
    throw new AppError('BELOW_MINIMUM', `Minimum order for delivery to ${p.postcode?.normalised} is £${(p.cart.minOrderPence / 100).toFixed(2)}`, {
      details: { minOrderPence: p.cart.minOrderPence, subtotalPence: p.cart.subtotalPence },
    })
  }

  const isCash = input.paymentMethod === 'cash'
  const status: OrderStatus = isCash ? 'placed' : 'pending_payment'

  // 6. One short transaction: order + items + modifiers + history (+ email for cash).
  let orderId: number | null = null
  for (let attempt = 0; attempt < 4 && orderId === null; attempt++) {
    try {
      orderId = await db().transaction(async (tx) => {
        const [{ id }] = await tx
          .insert(orders)
          .values({
            orderNumber: newOrderNumber(),
            trackingToken: newTrackingToken(),
            idempotencyKey: input.idempotencyKey,
            userId: user?.id ?? null,
            branchId: p.branch.id,
            fulfilment: input.fulfilment,
            status,
            paymentMethod: input.paymentMethod,
            paymentStatus: 'unpaid',
            customerName: input.customer.name,
            customerEmail: input.customer.email,
            customerPhone: input.customer.phone,
            deliveryLine1: input.fulfilment === 'delivery' ? input.address!.line1 : null,
            deliveryLine2: input.fulfilment === 'delivery' ? (input.address!.line2 ?? null) : null,
            deliveryCity: input.fulfilment === 'delivery' ? input.address!.city : null,
            deliveryPostcode: p.postcode?.normalised ?? null,
            deliveryInstructions: input.fulfilment === 'delivery' ? (input.address!.instructions ?? null) : null,
            subtotalPence: p.cart.subtotalPence,
            deliveryFeePence: p.cart.deliveryFeePence,
            discountPence: p.cart.discountPence,
            totalPence: p.cart.totalPence,
            customerNotes: input.notes ?? null,
            scheduledFor: p.scheduledFor,
            estimatedReadyAt: p.estimatedReadyAt,
            placedAt: isCash ? now : null,
          })
          .$returningId()

        for (const line of p.cart.lines) {
          const [{ id: itemId }] = await tx
            .insert(orderItems)
            .values({
              orderId: id,
              productId: line.productId,
              productName: line.productName,
              unitPricePence: line.unitPricePence,
              quantity: line.quantity,
              lineTotalPence: line.lineTotalPence,
              notes: line.notes,
            })
            .$returningId()
          if (line.modifiers.length) {
            await tx.insert(orderItemModifiers).values(
              line.modifiers.map((m) => ({ orderItemId: itemId, modifierId: m.modifierId, groupName: m.groupName, modifierName: m.modifierName, priceDeltaPence: m.priceDeltaPence })),
            )
          }
        }

        await insertHistory(tx, { orderId: id, from: null, to: status, byUserId: user?.id ?? null, note: isCash ? 'Cash order placed' : 'Awaiting card payment' })

        if (isCash) {
          await tx.insert(payments).values({ orderId: id, provider: 'cash', amountPence: p.cart.totalPence, status: 'pending' })
          const detail = await loadOrderDetail(tx, eq(orders.id, id))
          await enqueueEmail(tx, { to: input.customer.email, template: 'order_confirmation', payload: orderEmailPayload(detail!) })
        }
        return id
      })
    } catch (err) {
      if (isDuplicateKey(err, 'idempotency_key')) {
        // Lost a race with a concurrent identical request.
        const id = await findByIdempotencyKey(input.idempotencyKey, user, input.customer.email)
        if (id) return resultFor(id)
      }
      if (isDuplicateKey(err, 'order_number') || isDuplicateKey(err, 'tracking_token')) continue // retry with new random values
      throw err
    }
  }
  if (orderId === null) throw new AppError('INTERNAL', 'Could not create order, please try again')

  if (isCash) kickOutbox()
  // 7. Card: PaymentIntent is created outside the transaction.
  return resultFor(orderId)
}

// ─────────────────────────────────────────────────────────────────────────
// Status changes
// ─────────────────────────────────────────────────────────────────────────

const STATUS_EMAIL: Partial<Record<OrderStatus, EmailTemplate>> = {
  accepted: 'order_accepted',
  out_for_delivery: 'order_out_for_delivery',
  cancelled: 'order_cancelled',
  rejected: 'order_cancelled',
}

export async function changeOrderStatus(opts: {
  orderNumber: string
  to: OrderStatus
  actor: CurrentUser | 'system'
  note?: string | null
  ip?: string | null
}) {
  const conn = db()
  const [order] = await conn
    .select({ id: orders.id, status: orders.status, fulfilment: orders.fulfilment, branchId: orders.branchId, paymentMethod: orders.paymentMethod, paymentStatus: orders.paymentStatus })
    .from(orders)
    .where(eq(orders.orderNumber, opts.orderNumber))
    .limit(1)
  if (!order) throw notFound('Order')
  if (opts.actor !== 'system') await requireBranchAccess(opts.actor, order.branchId)

  const actorRole = opts.actor === 'system' ? 'system' : opts.actor.role
  const check = checkTransition(order.status, opts.to, actorRole, order.fulfilment)
  if (!check.ok) {
    if (check.reason === 'forbidden') throw forbidden(`You can't move an order from ${order.status} to ${opts.to}`)
    throw new AppError('INVALID_TRANSITION', `An order can't go from ${order.status} to ${opts.to}`)
  }

  const now = new Date()
  const ending = opts.to === 'cancelled' || opts.to === 'rejected'
  const tsKey = STATUS_TIMESTAMP[opts.to as keyof typeof STATUS_TIMESTAMP]
  const cashCollected = opts.to === 'completed' && order.paymentMethod === 'cash'

  await conn.transaction(async (tx) => {
    const result = await tx
      .update(orders)
      .set({
        status: opts.to,
        ...(tsKey ? { [tsKey]: now } : {}),
        ...(ending ? { cancelReason: opts.note?.slice(0, 255) ?? null } : {}),
        ...(cashCollected ? { paymentStatus: 'paid' as const } : {}),
      })
      // Conditional on the status we read: if someone else changed it first, nothing updates.
      .where(and(eq(orders.id, order.id), eq(orders.status, order.status)))
    if (affectedRows(result) === 0) throw conflict('This order was just updated by someone else. Refresh and try again.')

    if (cashCollected) {
      await tx.update(payments).set({ status: 'succeeded' }).where(and(eq(payments.orderId, order.id), eq(payments.provider, 'cash')))
    }
    if (ending && order.paymentMethod === 'cash') {
      await tx.update(payments).set({ status: 'failed', failureReason: 'Order cancelled' }).where(and(eq(payments.orderId, order.id), eq(payments.provider, 'cash')))
    }
    await insertHistory(tx, { orderId: order.id, from: order.status, to: opts.to, byUserId: opts.actor === 'system' ? null : opts.actor.id, note: opts.note })

    const template = opts.to === 'ready' && order.fulfilment === 'collection' ? 'order_ready' : STATUS_EMAIL[opts.to]
    if (template) {
      const detail = await loadOrderDetail(tx, eq(orders.id, order.id))
      if (detail) await enqueueEmail(tx, { to: detail.customerEmail, template, payload: orderEmailPayload(detail, { reason: opts.note ?? null }) })
    }
  })

  // Paid card order cancelled/rejected → full refund (outside the transaction).
  let refund: { refundedPence: number } | { error: string } | null = null
  if (ending && order.paymentMethod === 'card' && (order.paymentStatus === 'paid' || order.paymentStatus === 'partially_refunded')) {
    try {
      refund = await refundOrder({ orderId: order.id, reason: opts.note ?? `Order ${opts.to}`, actorUserId: opts.actor === 'system' ? null : opts.actor.id, ip: opts.ip })
    } catch (err) {
      console.error(`[orders] automatic refund failed for ${opts.orderNumber}`, err)
      refund = { error: 'Automatic refund failed — refund this order manually from the Stripe dashboard or retry.' }
    }
  }
  kickOutbox()
  return { orderNumber: opts.orderNumber, status: opts.to, refund }
}

/** Cron: mark card orders that were never paid as expired. */
export async function expireStalePendingOrders(now = new Date()) {
  const cutoff = addMinutes(now, -PENDING_PAYMENT_TTL_MIN)
  const stale = await db()
    .select({ id: orders.id })
    .from(orders)
    .where(and(eq(orders.status, 'pending_payment'), lte(orders.createdAt, cutoff)))
    .orderBy(asc(orders.id))
    .limit(200)
  let expired = 0
  for (const { id } of stale) {
    const ok = await db().transaction(async (tx) => {
      const r = await tx.update(orders).set({ status: 'expired' }).where(and(eq(orders.id, id), eq(orders.status, 'pending_payment')))
      if (affectedRows(r) === 0) return false
      await insertHistory(tx, { orderId: id, from: 'pending_payment', to: 'expired', byUserId: null, note: `Not paid within ${PENDING_PAYMENT_TTL_MIN} minutes` })
      return true
    })
    if (ok) {
      expired++
      await cancelPaymentIntent(id)
    }
  }
  return { expired }
}

// ─────────────────────────────────────────────────────────────────────────
// Reads
// ─────────────────────────────────────────────────────────────────────────

export async function getOrderByTrackingToken(token: string) {
  const o = await loadOrderDetail(db(), eq(orders.trackingToken, token))
  if (!o) throw notFound('Order')
  return toCustomerOrder(o)
}

export async function getOrderForCustomer(user: CurrentUser, orderNumber: string) {
  const o = await loadOrderDetail(db(), and(eq(orders.orderNumber, orderNumber), eq(orders.userId, user.id))!)
  if (!o) throw notFound('Order')
  // their own order, so the tracking link is theirs to use
  return { ...toCustomerOrder(o), trackingToken: o.trackingToken }
}

/** Keyset-paginated: pass the returned `nextCursor` to get the next page. */
export async function listOrdersForUser(userId: string, opts: { cursor?: number; limit: number }) {
  const rows = await db()
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      fulfilment: orders.fulfilment,
      totalPence: orders.totalPence,
      paymentMethod: orders.paymentMethod,
      paymentStatus: orders.paymentStatus,
      createdAt: orders.createdAt,
      placedAt: orders.placedAt,
    })
    .from(orders)
    .where(and(eq(orders.userId, userId), opts.cursor ? lt(orders.id, opts.cursor) : undefined))
    .orderBy(desc(orders.id))
    .limit(opts.limit + 1)
  const hasMore = rows.length > opts.limit
  const page = rows.slice(0, opts.limit)
  return { orders: page.map(({ id: _id, ...o }) => o), nextCursor: hasMore ? page[page.length - 1].id : null }
}

export async function getOrderForStaff(user: CurrentUser, orderNumber: string) {
  const o = await loadOrderDetail(db(), eq(orders.orderNumber, orderNumber))
  if (!o) throw notFound('Order')
  await requireBranchAccess(user, o.branchId)
  return toStaffOrder(db(), o)
}

/**
 * Admin orders board.
 * - `since`: rows changed after this time (for 10 s polling), oldest first.
 * - otherwise: newest first, keyset-paginated with `cursor`.
 */
/**
 * Admin search box: an order number matches exactly, an email/phone by
 * prefix (indexed), anything else by customer-name prefix.
 */
function searchFilter(q: string): SQL | undefined {
  const s = q.trim()
  if (!s) return undefined
  const esc = s.replace(/[\\%_]/g, (c) => `\\${c}`)
  if (/^FB-[0-9A-Z]{6}$/i.test(s)) return eq(orders.orderNumber, s.toUpperCase())
  if (s.includes('@')) return like(orders.customerEmail, `${esc.toLowerCase()}%`)
  const digits = s.replace(/[\s()-]/g, '')
  if (/^\+?\d{4,}$/.test(digits)) return like(orders.customerPhone, `${digits}%`)
  return or(like(orders.customerName, `${esc}%`), like(orders.orderNumber, `${esc.toUpperCase()}%`))
}

export async function listOrdersForStaff(
  user: CurrentUser,
  opts: {
    branchId?: number
    statuses?: OrderStatus[]
    since?: Date
    cursor?: number
    limit: number
    q?: string
    from?: Date
    to?: Date
    fulfilment?: 'delivery' | 'collection'
    paymentMethod?: 'card' | 'cash'
    /** attach each order's lines (for the kitchen board) */
    expandItems?: boolean
  },
) {
  const allowed = await accessibleBranchIds(user.id, user.role)
  let branchFilter: SQL | undefined
  if (opts.branchId) {
    await requireBranchAccess(user, opts.branchId)
    branchFilter = eq(orders.branchId, opts.branchId)
  } else if (allowed !== 'all') {
    if (allowed.length === 0) return { orders: [], nextCursor: null, nextSince: new Date() }
    branchFilter = inArray(orders.branchId, allowed)
  }
  // With no filters at all, the board shows active orders; any search/date/poll shows every status.
  const searching = !!(opts.since || opts.q || opts.from || opts.to)
  const statuses = opts.statuses?.length ? opts.statuses : searching ? undefined : [...ACTIVE_STATUSES]
  const serverTime = new Date()

  const rows = await db()
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      branchId: orders.branchId,
      status: orders.status,
      fulfilment: orders.fulfilment,
      paymentMethod: orders.paymentMethod,
      paymentStatus: orders.paymentStatus,
      customerName: orders.customerName,
      customerPhone: orders.customerPhone,
      customerNotes: orders.customerNotes,
      deliveryLine1: orders.deliveryLine1,
      deliveryLine2: orders.deliveryLine2,
      deliveryCity: orders.deliveryCity,
      deliveryPostcode: orders.deliveryPostcode,
      deliveryInstructions: orders.deliveryInstructions,
      totalPence: orders.totalPence,
      scheduledFor: orders.scheduledFor,
      estimatedReadyAt: orders.estimatedReadyAt,
      placedAt: orders.placedAt,
      createdAt: orders.createdAt,
      updatedAt: orders.updatedAt,
    })
    .from(orders)
    .where(
      and(
        branchFilter,
        statuses ? inArray(orders.status, statuses) : undefined,
        opts.q ? searchFilter(opts.q) : undefined,
        opts.from ? gte(orders.createdAt, opts.from) : undefined,
        opts.to ? lt(orders.createdAt, opts.to) : undefined,
        opts.fulfilment ? eq(orders.fulfilment, opts.fulfilment) : undefined,
        opts.paymentMethod ? eq(orders.paymentMethod, opts.paymentMethod) : undefined,
        opts.since ? gt(orders.updatedAt, opts.since) : undefined,
        !opts.since && opts.cursor ? lt(orders.id, opts.cursor) : undefined,
      ),
    )
    .orderBy(opts.since ? asc(orders.updatedAt) : desc(orders.id))
    .limit(opts.limit + 1)

  const hasMore = rows.length > opts.limit
  const page = rows.slice(0, opts.limit)

  // Kitchen board: lines and chosen options for these orders (2 queries, however many orders).
  const itemsByOrder = new Map<number, { name: string; quantity: number; notes: string | null; options: string[] }[]>()
  if (opts.expandItems && page.length) {
    const ids = page.map((r) => r.id)
    const lines = await db().select({ id: orderItems.id, orderId: orderItems.orderId, name: orderItems.productName, quantity: orderItems.quantity, notes: orderItems.notes }).from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(asc(orderItems.id))
    const mods = lines.length ? await db().select({ orderItemId: orderItemModifiers.orderItemId, name: orderItemModifiers.modifierName }).from(orderItemModifiers).where(inArray(orderItemModifiers.orderItemId, lines.map((l) => l.id))).orderBy(asc(orderItemModifiers.id)) : []
    for (const l of lines) {
      const list = itemsByOrder.get(l.orderId) ?? []
      list.push({ name: l.name, quantity: l.quantity, notes: l.notes, options: mods.filter((m) => m.orderItemId === l.id).map((m) => m.name) })
      itemsByOrder.set(l.orderId, list)
    }
  }
  return {
    orders: page.map(({ id, ...o }) => (opts.expandItems ? { ...o, items: itemsByOrder.get(id) ?? [] } : o)),
    nextCursor: !opts.since && hasMore ? page[page.length - 1].id : null,
    /** Pass as `since` on the next poll. If more rows are waiting, it resumes from the last one returned. */
    nextSince: opts.since && hasMore ? page[page.length - 1].updatedAt : serverTime,
  }
}
