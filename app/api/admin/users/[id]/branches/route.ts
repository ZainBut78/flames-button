import { adminRoute, parseParams, userIdParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { setUserBranches } from '@/server/services/admin-users'
import { userBranchesSchema } from '@/server/validation/admin'

// PUT /api/admin/users/:id/branches { branchIds: [] } — which branches a staff member / manager works at.
export const PUT = adminRoute<{ id: string }>('users:manage', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, userIdParams)
  const { branchIds } = await parseJson(request, userBranchesSchema)
  return setUserBranches(id, branchIds, meta)
})
