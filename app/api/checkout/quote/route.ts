import { parseJson, route } from '@/server/lib/http'
import { RULES, clientIp, enforceRateLimit } from '@/server/lib/rate-limit'
import { quote } from '@/server/services/orders'
import { quoteSchema } from '@/server/validation/checkout'

// POST /api/checkout/quote — authoritative prices, delivery fee and ETA for a cart. Writes nothing.
export const POST = route(async (request) => {
  enforceRateLimit(RULES.quote, clientIp(request.headers))
  const input = await parseJson(request, quoteSchema)
  return quote(input)
})
