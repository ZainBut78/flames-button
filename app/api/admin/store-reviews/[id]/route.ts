import { z } from 'zod'
import { adminRoute, idParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { setStoreReviewStatus } from '@/server/services/store-reviews'

const body = z.object({ status: z.enum(['published', 'hidden']) })

// PATCH /api/admin/store-reviews/:id { status: "published" | "hidden" } — approve or hide (manager+).
export const PATCH = adminRoute<{ id: string }>('menu:edit', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, idParams)
  const { status } = await parseJson(request, body)
  return setStoreReviewStatus(id, status, meta)
})
