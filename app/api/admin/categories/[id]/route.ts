import { adminRoute, idParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { deleteCategory, updateCategory } from '@/server/services/admin-menu'
import { categoryUpdate } from '@/server/validation/admin'

export const PATCH = adminRoute<{ id: string }>('menu:edit', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return updateCategory(id, await parseJson(request, categoryUpdate), meta)
})

export const DELETE = adminRoute<{ id: string }>('menu:edit', async ({ params, meta }) => {
  const { id } = await parseParams(params, idParams)
  await deleteCategory(id, meta)
  return { deleted: true }
})
