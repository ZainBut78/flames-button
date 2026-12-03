import { z } from 'zod'
import { parseParams, route } from '@/server/lib/http'
import { RULES, clientIp, enforceRateLimit } from '@/server/lib/rate-limit'
import { getProductReviews } from '@/server/services/reviews'
import { idParam } from '@/server/validation/common'

const params = z.object({ id: idParam })

// GET /api/products/:id/reviews → { summary: { avg, count }, distribution, reviews[] }
export const GET = route(
  async (request, ctx: { params: Promise<{ id: string }> }) => {
    enforceRateLimit(RULES.reviewRead, clientIp(request.headers))
    const { id } = await parseParams(ctx.params, params)
    return getProductReviews(id)
  },
  { cacheControl: 'public, max-age=30' },
)
