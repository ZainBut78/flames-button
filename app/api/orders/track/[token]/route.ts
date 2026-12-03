import { z } from 'zod'
import { parseParams, route } from '@/server/lib/http'
import { RULES, clientIp, enforceRateLimit } from '@/server/lib/rate-limit'
import { getOrderByTrackingToken } from '@/server/services/orders'

const params = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })

// GET /api/orders/track/:token — guest-safe order tracking via the secret link in the confirmation email.
export const GET = route(async (request, ctx: { params: Promise<{ token: string }> }) => {
  enforceRateLimit(RULES.trackOrder, clientIp(request.headers))
  const { token } = await parseParams(ctx.params, params)
  return getOrderByTrackingToken(token)
})
