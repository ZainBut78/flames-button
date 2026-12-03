import { eq } from 'drizzle-orm'
import { requireBranchAccess } from '@/server/auth/session'
import { db } from '@/server/db/client'
import { orders } from '@/server/db/schema/orders'
import { adminRoute, orderNumberParams, parseParams } from '@/server/lib/admin-route'
import { AppError, notFound } from '@/server/lib/errors'
import { parseJson } from '@/server/lib/http'
import { refundOrder } from '@/server/services/payments'
import { refundSchema } from '@/server/validation/admin'

// POST /api/admin/orders/:orderNumber/refund { amountPence?, reason } — manager+, card orders only.
export const POST = adminRoute<{ orderNumber: string }>('orders:refund', async ({ request, params, meta }) => {
  const { orderNumber } = await parseParams(params, orderNumberParams)
  const body = await parseJson(request, refundSchema)
  const [order] = await db()
    .select({ id: orders.id, branchId: orders.branchId, paymentMethod: orders.paymentMethod })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1)
  if (!order) throw notFound('Order')
  await requireBranchAccess(meta.actor, order.branchId)
  if (order.paymentMethod !== 'card') throw new AppError('VALIDATION', 'Cash orders are refunded in person')
  const result = await refundOrder({ orderId: order.id, amountPence: body.amountPence, reason: body.reason, actorUserId: meta.actor.id, ip: meta.ip })
  if (result.refundedPence === 0) throw new AppError('CONFLICT', 'This order has no captured card payment to refund')
  return { orderNumber, ...result }
})
