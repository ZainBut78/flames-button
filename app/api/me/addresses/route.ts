import { requireUser } from '@/server/auth/session'
import { parseJson, route } from '@/server/lib/http'
import { createAddress, listAddresses } from '@/server/services/account'
import { createAddressSchema } from '@/server/validation/account'

// GET /api/me/addresses
export const GET = route(async () => ({ addresses: await listAddresses(await requireUser()) }))

// POST /api/me/addresses
export const POST = route(async (request) => {
  const user = await requireUser()
  const address = await createAddress(user, await parseJson(request, createAddressSchema))
  return Response.json(address, { status: 201, headers: { 'Cache-Control': 'no-store' } })
})
