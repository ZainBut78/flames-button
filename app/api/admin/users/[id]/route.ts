import { adminRoute, parseParams, userIdParams } from '@/server/lib/admin-route'
import { getUserDetail } from '@/server/services/admin-users'

// GET /api/admin/users/:id — profile, branches, order stats, recent orders, saved addresses.
export const GET = adminRoute<{ id: string }>('users:manage', async ({ params }) => {
  const { id } = await parseParams(params, userIdParams)
  return getUserDetail(id)
})
