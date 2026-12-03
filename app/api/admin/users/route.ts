import { adminRoute } from '@/server/lib/admin-route'
import { parseQuery } from '@/server/lib/http'
import { listUsers } from '@/server/services/admin-users'
import { usersQuery } from '@/server/validation/admin'

// GET /api/admin/users?q=&role=&cursor=&limit= — admin only.
export const GET = adminRoute('users:manage', async ({ request }) => listUsers(parseQuery(request, usersQuery)))
