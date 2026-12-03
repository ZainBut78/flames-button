import { z } from 'zod'
import { adminRoute, idParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { setReviewHidden } from '@/server/services/reviews'

const body = z.object({ hidden: z.boolean() })

// PATCH /api/admin/reviews/:id { hidden } — hide abusive or off-topic reviews (manager+).
export const PATCH = adminRoute<{ id: string }>('menu:edit', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, idParams)
  const { hidden } = await parseJson(request, body)
  return setReviewHidden(id, hidden, meta)
})
