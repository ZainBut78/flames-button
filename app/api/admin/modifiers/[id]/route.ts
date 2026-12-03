import { adminRoute, idParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { deleteModifier, updateModifier } from '@/server/services/admin-menu'
import { modifierUpdate } from '@/server/validation/admin'

export const PATCH = adminRoute<{ id: string }>('menu:edit', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return updateModifier(id, await parseJson(request, modifierUpdate), meta)
})

export const DELETE = adminRoute<{ id: string }>('menu:edit', async ({ params, meta }) => {
  const { id } = await parseParams(params, idParams)
  await deleteModifier(id, meta)
  return { deleted: true }
})
