import { headers } from 'next/headers'
import { auth } from '@/server/auth/auth'
import { requireUser } from '@/server/auth/session'
import { parseJson, route } from '@/server/lib/http'
import { RULES, enforceRateLimit } from '@/server/lib/rate-limit'
import { deleteAccount, getProfile, updateProfile } from '@/server/services/account'
import { updateProfileSchema } from '@/server/validation/account'

// GET /api/me
export const GET = route(async () => getProfile(await requireUser()))

// PATCH /api/me { name?, phone?, marketingOptIn? } — role/email can't be changed here.
export const PATCH = route(async (request) => {
  const user = await requireUser()
  enforceRateLimit(RULES.account, user.id)
  return updateProfile(user, await parseJson(request, updateProfileSchema))
})

// DELETE /api/me — UK GDPR erasure. Orders are anonymised, everything else deleted.
export const DELETE = route(async () => {
  const user = await requireUser()
  enforceRateLimit(RULES.account, user.id)
  await deleteAccount(user)
  // Clear the session cookie.
  await auth().api.signOut({ headers: await headers() }).catch(() => {})
  return { deleted: true }
})
