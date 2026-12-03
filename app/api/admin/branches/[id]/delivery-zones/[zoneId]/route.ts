import { adminRoute, branchZoneParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { deleteZone, updateZone } from '@/server/services/admin-branches'
import { zoneUpdate } from '@/server/validation/admin'

export const PATCH = adminRoute<{ id: string; zoneId: string }>('branches:edit', async ({ request, params, meta }) => {
  const { id, zoneId } = await parseParams(params, branchZoneParams)
  return updateZone(id, zoneId, await parseJson(request, zoneUpdate), meta)
})

export const DELETE = adminRoute<{ id: string; zoneId: string }>('branches:edit', async ({ params, meta }) => {
  const { id, zoneId } = await parseParams(params, branchZoneParams)
  await deleteZone(id, zoneId, meta)
  return { deleted: true }
})
