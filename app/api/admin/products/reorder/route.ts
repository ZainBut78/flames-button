import { z } from 'zod'
import { adminRoute } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { reorderProducts } from '@/server/services/admin-menu'
import { reorderSchema } from '@/server/validation/admin'

const body = reorderSchema.extend({ categoryId: z.int().positive() })

// PUT /api/admin/products/reorder { categoryId, ids: [...] } — order of products inside one category.
export const PUT = adminRoute('menu:edit', async ({ request, meta }) => {
  const { categoryId, ids } = await parseJson(request, body)
  return { products: await reorderProducts(categoryId, ids, meta) }
})
