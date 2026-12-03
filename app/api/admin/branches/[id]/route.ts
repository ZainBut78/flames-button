import { adminRoute, idParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { updateBranch } from '@/server/services/admin-branches'
import { branchUpdate } from '@/server/validation/admin'

// PATCH /api/admin/branches/:id — details, delivery/collection switches, "pause orders", prep time.
export const PATCH = adminRoute<{ id: string }>('branches:edit', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return updateBranch(id, await parseJson(request, branchUpdate), meta)
})
