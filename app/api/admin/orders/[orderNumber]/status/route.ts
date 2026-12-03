import { adminRoute, orderNumberParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { changeOrderStatus } from '@/server/services/orders'
import { changeStatusSchema } from '@/server/validation/admin'

// PATCH /api/admin/orders/:orderNumber/status { to, note? }
// Role rules (e.g. only managers cancel) are enforced by the order state machine.
export const PATCH = adminRoute<{ orderNumber: string }>('orders:update_status', async ({ request, params, meta }) => {
  const { orderNumber } = await parseParams(params, orderNumberParams)
  const body = await parseJson(request, changeStatusSchema)
  return changeOrderStatus({ orderNumber, to: body.to, note: body.note, actor: meta.actor, ip: meta.ip })
})
