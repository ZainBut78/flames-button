import { adminRoute, parseParams, userIdParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { setUserRole } from '@/server/services/admin-users'
import { roleSchema } from '@/server/validation/admin'

// PATCH /api/admin/users/:id/role { role } — can't change your own role or demote the last admin.
export const PATCH = adminRoute<{ id: string }>('users:manage', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, userIdParams)
  const { role } = await parseJson(request, roleSchema)
  return setUserRole(id, role, meta)
})
