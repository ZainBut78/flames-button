import { z } from 'zod'
import { adminRoute } from '@/server/lib/admin-route'
import { parseQuery } from '@/server/lib/http'
import { listReviewsAdmin } from '@/server/services/reviews'
import { cursorParam, idParam, limitParam } from '@/server/validation/common'

const query = z.object({
  productId: idParam.optional(),
  hidden: z.enum(['true', 'false']).optional().transform((v) => (v === undefined ? undefined : v === 'true')),
  cursor: cursorParam,
  limit: limitParam,
})

// GET /api/admin/reviews?productId=&hidden=&cursor=&limit= — moderation list (manager+).
export const GET = adminRoute('menu:edit', async ({ request }) => listReviewsAdmin(parseQuery(request, query)))
