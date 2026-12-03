import { z } from 'zod'
import { adminRoute } from '@/server/lib/admin-route'
import { parseQuery } from '@/server/lib/http'
import { localDateRange } from '@/server/lib/time'
import { topProducts } from '@/server/services/reports'
import { reportRangeQuery } from '@/server/validation/admin'

const limitQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(10) })

// GET /api/admin/reports/top-products?from&to&branchId&limit=10 → best sellers by quantity.
export const GET = adminRoute('reports:view', async ({ request, meta }) => {
  const q = parseQuery(request, reportRangeQuery)
  const { limit } = parseQuery(request, limitQuery)
  return topProducts(meta.actor, localDateRange(q.from, q.to), q.branchId, limit)
})
