import { adminRoute, idParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { deleteModifierGroup, updateModifierGroup } from '@/server/services/admin-menu'
import { modifierGroupUpdate } from '@/server/validation/admin'

export const PATCH = adminRoute<{ id: string }>('menu:edit', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return updateModifierGroup(id, await parseJson(request, modifierGroupUpdate), meta)
})

export const DELETE = adminRoute<{ id: string }>('menu:edit', async ({ params, meta }) => {
  const { id } = await parseParams(params, idParams)
  await deleteModifierGroup(id, meta)
  return { deleted: true }
})
