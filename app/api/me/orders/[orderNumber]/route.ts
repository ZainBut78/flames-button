import { z } from 'zod'
import { requireUser } from '@/server/auth/session'
import { parseParams, route } from '@/server/lib/http'
import { getOrderForCustomer } from '@/server/services/orders'

const params = z.object({ orderNumber: z.string().regex(/^FB-[0-9A-Z]{6}$/) })

// GET /api/me/orders/:orderNumber — only the signed-in customer's own orders.
export const GET = route(async (_request, ctx: { params: Promise<{ orderNumber: string }> }) => {
  const user = await requireUser()
  const { orderNumber } = await parseParams(ctx.params, params)
  return getOrderForCustomer(user, orderNumber)
})
