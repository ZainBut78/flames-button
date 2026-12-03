import { z } from 'zod'
import { adminRoute, created } from '@/server/lib/admin-route'
import { parseJson, parseQuery } from '@/server/lib/http'
import { createProduct, listProductsAdmin } from '@/server/services/admin-menu'
import { productCreate } from '@/server/validation/admin'
import { idParam } from '@/server/validation/common'

const query = z.object({ categoryId: idParam.optional() })

export const GET = adminRoute('menu:edit', async ({ request }) => ({
  products: await listProductsAdmin(parseQuery(request, query).categoryId),
}))

export const POST = adminRoute('menu:edit', async ({ request, meta }) =>
  created(await createProduct(await parseJson(request, productCreate), meta)),
)
