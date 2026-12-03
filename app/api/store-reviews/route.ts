import { z } from 'zod'
import { parseJson, route } from '@/server/lib/http'
import { RULES, clientIp, enforceRateLimit } from '@/server/lib/rate-limit'
import { createStoreReview } from '@/server/services/store-reviews'

const body = z.object({
  name: z.string().trim().min(2, 'Please tell us your first name').max(60),
  rating: z.int().min(1, 'Tap a star to rate us').max(5),
  comment: z.string().trim().min(10, 'Please write a few words (at least 10 characters)').max(1000),
  /** honeypot: real people never see or fill this */
  company: z.string().max(200).optional(),
})

// POST /api/store-reviews { name, rating 1-5, comment } → 201. The review waits for admin approval before it is shown.
export const POST = route(async (request) => {
  enforceRateLimit(RULES.review, `store:${clientIp(request.headers)}`)
  const { company, ...input } = await parseJson(request, body)
  // A bot filled the hidden field: pretend it worked, store nothing.
  if (!company) await createStoreReview(input, clientIp(request.headers))
  return Response.json({ status: 'pending' }, { status: 201, headers: { 'Cache-Control': 'no-store' } })
})
