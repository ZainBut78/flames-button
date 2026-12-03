import { adminRoute, created } from '@/server/lib/admin-route'
import { parseJson } from '@/server/lib/http'
import { createCategory, listCategories } from '@/server/services/admin-menu'
import { categoryCreate } from '@/server/validation/admin'

export const GET = adminRoute('menu:edit', async () => ({ categories: await listCategories() }))

export const POST = adminRoute('menu:edit', async ({ request, meta }) =>
  created(await createCategory(await parseJson(request, categoryCreate), meta)),
)
