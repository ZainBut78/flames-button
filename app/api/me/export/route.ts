import { requireUser } from '@/server/auth/session'
import { route } from '@/server/lib/http'
import { RULES, enforceRateLimit } from '@/server/lib/rate-limit'
import { exportAccountData } from '@/server/services/account'

// GET /api/me/export — UK GDPR subject access: download everything we hold.
export const GET = route(async () => {
  const user = await requireUser()
  enforceRateLimit(RULES.account, user.id)
  const data = await exportAccountData(user)
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="flames-burton-my-data.json"',
      'Cache-Control': 'no-store',
    },
  })
})
