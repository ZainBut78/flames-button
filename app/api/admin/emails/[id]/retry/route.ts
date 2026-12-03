import { adminRoute, idParams, parseParams } from '@/server/lib/admin-route'
import { retryEmail } from '@/server/services/admin-emails'

// POST /api/admin/emails/:id/retry — requeue a failed order email.
export const POST = adminRoute<{ id: string }>('emails:manage', async ({ params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return retryEmail(id, meta)
})
