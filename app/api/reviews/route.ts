import { z } from 'zod'
import { getCurrentUser } from '@/server/auth/session'
import { parseJson, route } from '@/server/lib/http'
import { RULES, clientIp, enforceRateLimit } from '@/server/lib/rate-limit'
import { createReview } from '@/server/services/reviews'

const body = z.object({
  productId: z.int().positive(),
  rating: z.int().min(1, 'Choose 1–5 stars').max(5),
  comment: z.string().trim().max(500).optional().nullable(),
  name: z.string().trim().max(60).optional().nullable(),
})

// POST /api/reviews { productId, rating 1-5, comment?, name? } → { rating: { avg, count } }
// Guests can rate; limited to one rating per item per day per device/person and 6 per hour.
export const POST = route(async (request) => {
  const ip = clientIp(request.headers)
  const user = await getCurrentUser()
  enforceRateLimit(RULES.review, user ? `u:${user.id}` : `ip:${ip}`)
  const input = await parseJson(request, body)
  const result = await createReview(input, { user, ip })
  return Response.json(result, { status: 201, headers: { 'Cache-Control': 'no-store' } })
})
