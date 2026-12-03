import { adminRoute } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { reorderCategories } from '@/server/services/admin-menu'
import { reorderSchema } from '@/server/validation/admin'

// PUT /api/admin/categories/reorder { ids: [3, 1, 2] } — after drag-and-drop in the menu editor.
export const PUT = adminRoute('menu:edit', async ({ request, meta }) => ({
  categories: await reorderCategories((await parseJson(request, reorderSchema)).ids, meta),
}))
