import 'server-only'
import { and, asc, count, desc, eq, gte, inArray, lt, sql, sum, type SQL } from 'drizzle-orm'
import { db } from '@/server/db/client'
import { branches } from '@/server/db/schema/branches'
import { orderItems, orders, payments, type OrderStatus } from '@/server/db/schema/orders'
import type { CurrentUser } from '@/server/auth/session'
import { accessibleBranchIds, requireBranchAccess } from '@/server/auth/session'
import { localParts, nextDate } from '@/server/lib/time'

/** Orders that count as sales (not unpaid, cancelled, rejected or expired). */
export const SALE_STATUSES: OrderStatus[] = ['placed', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'completed']

export type Range = { from: string; to: string; start: Date; end: Date }

/** Branch filter respecting the user's access. `null` = user has no branches → empty report. */
async function branchScope(user: CurrentUser, branchId?: number): Promise<SQL | undefined | null> {
  if (branchId) {
    await requireBranchAccess(user, branchId)
    return eq(orders.branchId, branchId)
  }
  const ids = await accessibleBranchIds(user.id, user.role)
  if (ids === 'all') return undefined
  if (ids.length === 0) return null
  return inArray(orders.branchId, ids)
}

const inRange = (r: Range) => and(gte(orders.createdAt, r.start), lt(orders.createdAt, r.end))
const n = (v: unknown) => Number(v ?? 0)

export async function salesSummary(user: CurrentUser, range: Range, branchId?: number) {
  const scope = await branchScope(user, branchId)
  const empty = { range: { from: range.from, to: range.to }, orders: 0, grossPence: 0, refundedPence: 0, netPence: 0, averageOrderPence: 0, byStatus: {}, byFulfilment: {}, byPaymentMethod: {} }
  if (scope === null) return empty

  const [groups, [refunds]] = await Promise.all([
    db()
      .select({ status: orders.status, fulfilment: orders.fulfilment, paymentMethod: orders.paymentMethod, orders: count(), grossPence: sum(orders.totalPence) })
      .from(orders)
      .where(and(scope, inRange(range)))
      .groupBy(orders.status, orders.fulfilment, orders.paymentMethod),
    db()
      .select({ refundedPence: sum(payments.refundedPence) })
      .from(payments)
      .innerJoin(orders, eq(orders.id, payments.orderId))
      .where(and(scope, inRange(range))),
  ])

  const byStatus: Record<string, number> = {}
  const byFulfilment: Record<string, { orders: number; grossPence: number }> = {}
  const byPaymentMethod: Record<string, { orders: number; grossPence: number }> = {}
  let salesCount = 0
  let gross = 0
  for (const g of groups) {
    byStatus[g.status] = (byStatus[g.status] ?? 0) + g.orders
    if (!SALE_STATUSES.includes(g.status)) continue
    const pence = n(g.grossPence)
    salesCount += g.orders
    gross += pence
    const f = (byFulfilment[g.fulfilment] ??= { orders: 0, grossPence: 0 })
    f.orders += g.orders
    f.grossPence += pence
    const p = (byPaymentMethod[g.paymentMethod] ??= { orders: 0, grossPence: 0 })
    p.orders += g.orders
    p.grossPence += pence
  }
  const refunded = n(refunds?.refundedPence)
  return {
    range: { from: range.from, to: range.to },
    orders: salesCount,
    grossPence: gross,
    refundedPence: refunded,
    netPence: gross - refunded,
    averageOrderPence: salesCount ? Math.round(gross / salesCount) : 0,
    byStatus,
    byFulfilment,
    byPaymentMethod,
  }
}

/**
 * Sales per local day and per local hour-of-day (peak times). Grouped by UTC
 * hour in SQL (≤ 24 × days rows), then folded into Europe/London in JS — so it
 * doesn't depend on MySQL's time-zone tables being installed.
 */
export async function salesTimeline(user: CurrentUser, range: Range, branchId?: number) {
  const days = new Map<string, { date: string; orders: number; grossPence: number }>()
  for (let d = range.from; d <= range.to; d = nextDate(d)) days.set(d, { date: d, orders: 0, grossPence: 0 })
  const byHour = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0, grossPence: 0 }))

  const scope = await branchScope(user, branchId)
  if (scope !== null) {
    const hourExpr = sql<string>`DATE_FORMAT(${orders.createdAt}, '%Y-%m-%dT%H:00:00Z')`
    const rows = await db()
      .select({ hourUtc: hourExpr, orders: count(), grossPence: sum(orders.totalPence) })
      .from(orders)
      .where(and(scope, inRange(range), inArray(orders.status, SALE_STATUSES)))
      .groupBy(hourExpr)
    for (const r of rows) {
      const local = localParts(new Date(r.hourUtc))
      const day = days.get(local.date)
      const pence = n(r.grossPence)
      if (day) {
        day.orders += r.orders
        day.grossPence += pence
      }
      const h = byHour[Math.floor(local.minutes / 60)]
      h.orders += r.orders
      h.grossPence += pence
    }
  }
  return { range: { from: range.from, to: range.to }, days: [...days.values()], byHour }
}

export async function topProducts(user: CurrentUser, range: Range, branchId: number | undefined, limit: number) {
  const scope = await branchScope(user, branchId)
  if (scope === null) return { range: { from: range.from, to: range.to }, products: [] }
  const qty = sum(orderItems.quantity)
  const rows = await db()
    .select({ productId: orderItems.productId, name: orderItems.productName, quantity: qty, grossPence: sum(orderItems.lineTotalPence) })
    .from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(scope, inRange(range), inArray(orders.status, SALE_STATUSES)))
    .groupBy(orderItems.productId, orderItems.productName)
    .orderBy(desc(qty))
    .limit(limit)
  return { range: { from: range.from, to: range.to }, products: rows.map((r) => ({ ...r, quantity: n(r.quantity), grossPence: n(r.grossPence) })) }
}

// ── CSV export ─────────────────────────────────────────────────────────

/** Neutralise spreadsheet formula injection and quote every cell. */
function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return `"${s.replace(/"/g, '""')}"`
}
const pounds = (p: number) => (p / 100).toFixed(2)
const londonDateTime = (d: Date | null) => {
  if (!d) return ''
  const l = localParts(d)
  return `${l.date} ${String(Math.floor(l.minutes / 60)).padStart(2, '0')}:${String(l.minutes % 60).padStart(2, '0')}`
}

const CSV_HEADER = [
  'order_number', 'created_at_london', 'placed_at_london', 'branch', 'status', 'fulfilment', 'payment_method', 'payment_status',
  'customer_name', 'customer_email', 'customer_phone', 'delivery_postcode', 'items',
  'subtotal_gbp', 'delivery_fee_gbp', 'discount_gbp', 'total_gbp', 'refunded_gbp',
]

/** Streams orders as CSV in batches of 500 (keyset by id) — constant memory for any range. */
export async function ordersCsvStream(user: CurrentUser, range: Range, branchId?: number): Promise<ReadableStream<Uint8Array>> {
  const scope = await branchScope(user, branchId)
  const enc = new TextEncoder()
  const branchNames = new Map((await db().select({ id: branches.id, name: branches.name }).from(branches)).map((b) => [b.id, b.name]))
  let cursor = 0
  let done = scope === null

  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(enc.encode('﻿' + CSV_HEADER.join(',') + '\r\n')) // BOM so Excel reads UTF-8 (£, accents)
    },
    async pull(controller) {
      if (done) return controller.close()
      const batch = await db()
        .select()
        .from(orders)
        .where(and(scope ?? undefined, inRange(range), cursor ? gte(orders.id, cursor + 1) : undefined))
        .orderBy(asc(orders.id))
        .limit(500)
      if (batch.length === 0) {
        done = true
        return controller.close()
      }
      cursor = batch[batch.length - 1].id
      const ids = batch.map((o) => o.id)
      const [items, pays] = await Promise.all([
        db().select({ orderId: orderItems.orderId, name: orderItems.productName, quantity: orderItems.quantity }).from(orderItems).where(inArray(orderItems.orderId, ids)),
        db().select({ orderId: payments.orderId, refunded: payments.refundedPence }).from(payments).where(inArray(payments.orderId, ids)),
      ])
      let chunk = ''
      for (const o of batch) {
        const lineSummary = items.filter((i) => i.orderId === o.id).map((i) => `${i.quantity}x ${i.name}`).join('; ')
        const refunded = pays.filter((p) => p.orderId === o.id).reduce((s, p) => s + p.refunded, 0)
        chunk +=
          [
            o.orderNumber, londonDateTime(o.createdAt), londonDateTime(o.placedAt), branchNames.get(o.branchId) ?? o.branchId, o.status, o.fulfilment,
            o.paymentMethod, o.paymentStatus, o.customerName, o.customerEmail, o.customerPhone, o.deliveryPostcode, lineSummary,
            pounds(o.subtotalPence), pounds(o.deliveryFeePence), pounds(o.discountPence), pounds(o.totalPence), pounds(refunded),
          ]
            .map(csvCell)
            .join(',') + '\r\n'
      }
      controller.enqueue(enc.encode(chunk))
      if (batch.length < 500) done = true
    },
  })
}
