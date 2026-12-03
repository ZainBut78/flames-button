import { adminRoute, idParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { setAcceptingOrders } from '@/server/services/admin-branches'
import { acceptingSchema } from '@/server/validation/admin'

// PATCH /api/admin/branches/:id/accepting { acceptingOrders: false } — staff "pause orders" when the kitchen is slammed.
export const PATCH = adminRoute<{ id: string }>('branches:pause', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, idParams)
  const { acceptingOrders } = await parseJson(request, acceptingSchema)
  return setAcceptingOrders(id, acceptingOrders, meta)
})
