import { z } from 'zod'
import { requireUser } from '@/server/auth/session'
import { parseJson, parseParams, route } from '@/server/lib/http'
import { deleteAddress, updateAddress } from '@/server/services/account'
import { updateAddressSchema } from '@/server/validation/account'
import { idParam } from '@/server/validation/common'

type Ctx = { params: Promise<{ id: string }> }
const params = z.object({ id: idParam })

// PATCH /api/me/addresses/:id
export const PATCH = route(async (request, ctx: Ctx) => {
  const user = await requireUser()
  const { id } = await parseParams(ctx.params, params)
  return updateAddress(user, id, await parseJson(request, updateAddressSchema))
})

// DELETE /api/me/addresses/:id
export const DELETE = route(async (_request, ctx: Ctx) => {
  const user = await requireUser()
  const { id } = await parseParams(ctx.params, params)
  await deleteAddress(user, id)
  return { deleted: true }
})
