import { adminRoute, idParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { listBranchAvailability, setProductAvailability } from '@/server/services/admin-menu'
import { availabilitySchema } from '@/server/validation/admin'

// GET /api/admin/branches/:id/availability — every product with isAvailable at this branch (staff sold-out screen).
export const GET = adminRoute<{ id: string }>('menu:toggle_availability', async ({ params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return { products: await listBranchAvailability(meta.actor, id) }
})

// PATCH /api/admin/branches/:id/availability { productId, isAvailable } — staff "sold out" toggle.
export const PATCH = adminRoute<{ id: string }>('menu:toggle_availability', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return setProductAvailability(id, await parseJson(request, availabilitySchema), meta)
})
