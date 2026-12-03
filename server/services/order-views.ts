import 'server-only'
import { asc, eq, inArray, type SQL } from 'drizzle-orm'
import type { DbOrTx } from '@/server/db/client'
import { branches } from '@/server/db/schema/branches'
import { orderItemModifiers, orderItems, orderStatusHistory, orders, payments, type OrderStatus } from '@/server/db/schema/orders'
import { env } from '@/server/lib/env'
import type { OrderEmailPayload } from './email/templates'

export type OrderRow = typeof orders.$inferSelect

export type OrderDetail = OrderRow & {
  branch: { id: number; slug: string; name: string; phone: string }
  items: {
    id: number
    productId: number | null
    productName: string
    quantity: number
    unitPricePence: number
    lineTotalPence: number
    notes: string | null
    modifiers: { modifierId: number | null; groupName: string; modifierName: string; priceDeltaPence: number }[]
  }[]
}

export async function loadOrderDetail(conn: DbOrTx, where: SQL): Promise<OrderDetail | null> {
  const [row] = await conn
    .select({ order: orders, branch: { id: branches.id, slug: branches.slug, name: branches.name, phone: branches.phone } })
    .from(orders)
    .innerJoin(branches, eq(branches.id, orders.branchId))
    .where(where)
    .limit(1)
  if (!row) return null

  const items = await conn.select().from(orderItems).where(eq(orderItems.orderId, row.order.id)).orderBy(asc(orderItems.id))
  const mods = items.length
    ? await conn
        .select()
        .from(orderItemModifiers)
        .where(inArray(orderItemModifiers.orderItemId, items.map((i) => i.id)))
        .orderBy(asc(orderItemModifiers.id))
    : []

  return {
    ...row.order,
    branch: row.branch,
    items: items.map((i) => ({
      id: i.id,
      productId: i.productId,
      productName: i.productName,
      quantity: i.quantity,
      unitPricePence: i.unitPricePence,
      lineTotalPence: i.lineTotalPence,
      notes: i.notes,
      modifiers: mods
        .filter((m) => m.orderItemId === i.id)
        .map((m) => ({ modifierId: m.modifierId, groupName: m.groupName, modifierName: m.modifierName, priceDeltaPence: m.priceDeltaPence })),
    })),
  }
}

export function trackingUrl(token: string) {
  return `${env().APP_URL}/track/${token}`
}

/** What a customer (or guest with the tracking link) sees. No internal ids, no tokens. */
export function toCustomerOrder(o: OrderDetail) {
  return {
    orderNumber: o.orderNumber,
    status: o.status,
    fulfilment: o.fulfilment,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    branch: { slug: o.branch.slug, name: o.branch.name, phone: o.branch.phone },
    customerName: o.customerName,
    delivery:
      o.fulfilment === 'delivery'
        ? { line1: o.deliveryLine1, line2: o.deliveryLine2, city: o.deliveryCity, postcode: o.deliveryPostcode, instructions: o.deliveryInstructions }
        : null,
    items: o.items.map(({ id: _id, ...i }) => i),
    subtotalPence: o.subtotalPence,
    deliveryFeePence: o.deliveryFeePence,
    discountPence: o.discountPence,
    totalPence: o.totalPence,
    notes: o.customerNotes,
    scheduledFor: o.scheduledFor,
    estimatedReadyAt: o.estimatedReadyAt,
    placedAt: o.placedAt,
    readyAt: o.readyAt,
    completedAt: o.completedAt,
    cancelledAt: o.cancelledAt,
    cancelReason: o.cancelReason,
    createdAt: o.createdAt,
  }
}

/** Staff view: customer contact, history and payments too. */
export async function toStaffOrder(conn: DbOrTx, o: OrderDetail) {
  const [history, pays] = await Promise.all([
    conn
      .select({
        fromStatus: orderStatusHistory.fromStatus,
        toStatus: orderStatusHistory.toStatus,
        changedByUserId: orderStatusHistory.changedByUserId,
        note: orderStatusHistory.note,
        createdAt: orderStatusHistory.createdAt,
      })
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, o.id))
      .orderBy(asc(orderStatusHistory.createdAt), asc(orderStatusHistory.id)),
    conn
      .select({
        provider: payments.provider,
        status: payments.status,
        amountPence: payments.amountPence,
        refundedPence: payments.refundedPence,
        failureReason: payments.failureReason,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .where(eq(payments.orderId, o.id)),
  ])
  return {
    ...toCustomerOrder(o),
    branchId: o.branchId,
    customerEmail: o.customerEmail,
    customerPhone: o.customerPhone,
    isGuest: o.userId === null,
    acceptedAt: o.acceptedAt,
    outForDeliveryAt: o.outForDeliveryAt,
    updatedAt: o.updatedAt,
    history,
    payments: pays,
  }
}

export function orderEmailPayload(o: OrderDetail, extra: Partial<OrderEmailPayload> = {}): OrderEmailPayload {
  return {
    orderNumber: o.orderNumber,
    customerName: o.customerName,
    fulfilment: o.fulfilment,
    branchName: o.branch.name,
    totalPence: o.totalPence,
    trackingUrl: trackingUrl(o.trackingToken),
    estimatedReadyAt: o.estimatedReadyAt?.toISOString() ?? null,
    items: o.items.map((i) => ({
      name: i.productName,
      quantity: i.quantity,
      lineTotalPence: i.lineTotalPence,
      modifiers: i.modifiers.map((m) => m.modifierName),
    })),
    ...extra,
  }
}

export async function insertHistory(
  conn: DbOrTx,
  entry: { orderId: number; from: OrderStatus | null; to: OrderStatus; byUserId: string | null; note?: string | null },
) {
  await conn.insert(orderStatusHistory).values({
    orderId: entry.orderId,
    fromStatus: entry.from,
    toStatus: entry.to,
    changedByUserId: entry.byUserId,
    note: entry.note ?? null,
  })
}
