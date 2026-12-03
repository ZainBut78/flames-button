import { adminRoute, orderNumberParams, parseParams } from '@/server/lib/admin-route'
import { getOrderForStaff } from '@/server/services/orders'
import { nextStatuses } from '@/server/services/order-state'

// GET /api/admin/orders/:orderNumber — full detail incl. contact, history, payments and allowed next statuses.
export const GET = adminRoute<{ orderNumber: string }>('orders:view_branch', async ({ params, meta }) => {
  const { orderNumber } = await parseParams(params, orderNumberParams)
  const order = await getOrderForStaff(meta.actor, orderNumber)
  return { ...order, nextStatuses: nextStatuses(order.status, meta.actor.role, order.fulfilment) }
})
