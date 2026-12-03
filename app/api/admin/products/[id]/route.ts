import { adminRoute, idParams, parseParams } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { deleteProduct, getProductAdmin, updateProduct } from '@/server/services/admin-menu'
import { productUpdate } from '@/server/validation/admin'

export const GET = adminRoute<{ id: string }>('menu:edit', async ({ params }) => {
  const { id } = await parseParams(params, idParams)
  return getProductAdmin(id)
})

// PATCH — partial update; `allergens` / `modifierGroupIds` replace the whole set when present.
export const PATCH = adminRoute<{ id: string }>('menu:edit', async ({ request, params, meta }) => {
  const { id } = await parseParams(params, idParams)
  return updateProduct(id, await parseJson(request, productUpdate), meta)
})

export const DELETE = adminRoute<{ id: string }>('menu:edit', async ({ params, meta }) => {
  const { id } = await parseParams(params, idParams)
  await deleteProduct(id, meta)
  return { deleted: true }
})
