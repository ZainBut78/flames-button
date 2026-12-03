import { adminRoute, created } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { inviteStaff } from '@/server/services/admin-users'
import { inviteSchema } from '@/server/validation/admin'

// POST /api/admin/users/invite { name, email, role: staff|manager|admin, branchIds }
// Creates the account and emails a "set your password" link. The admin never handles the password.
export const POST = adminRoute('users:manage', async ({ request, meta }) => created(await inviteStaff(await parseJson(request, inviteSchema), meta)))
