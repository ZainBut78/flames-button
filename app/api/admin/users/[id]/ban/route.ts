import { adminRoute, parseParams, userIdParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { setUserBanned } from '@/server/services/admin-users'
import { banSchema } from '@/server/validation/admin'

// PATCH /api/admin/users/:id/ban { banned } — banning also signs them out everywhere.
export const PATCH = adminRoute<{ id: string }>('users:manage', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, userIdParams)
  const { banned } = await parseJson(request, banSchema)
  return setUserBanned(id, banned, meta)
})
