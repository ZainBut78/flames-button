import { adminRoute, created, idParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { createZone, listZones } from '@/server/services/admin-branches'
import { zoneCreate } from '@/server/validation/admin'

export const GET = adminRoute<{ id: string }>('orders:view_branch', async ({ params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return { zones: await listZones(meta.actor, id) }
})

// POST { postcodePrefix: "M14" | "M14 5" | "M", feePence, minOrderPence?, etaMinutes?, isActive? }
export const POST = adminRoute<{ id: string }>('branches:edit', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return created(await createZone(id, await parseJson(request, zoneCreate), meta))
})
