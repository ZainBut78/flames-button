import { adminRoute, parseParams, userIdParams } from '@/server/lib/admin-route'
import { sendUserPasswordLink } from '@/server/services/admin-users'

// POST /api/admin/users/:id/password-link — resend an invite or send a password-reset link.
export const POST = adminRoute<{ id: string }>('users:manage', async ({ params, meta }) => {
  const { id } = await parseParams(params, userIdParams)
  return sendUserPasswordLink(id, meta)
})
