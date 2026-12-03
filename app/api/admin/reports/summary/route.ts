import { adminRoute } from '@/server/lib/admin-route'
import { parseQuery } from '@/server/lib/http'
import { localDateRange } from '@/server/lib/time'
import { salesSummary } from '@/server/services/reports'
import { reportRangeQuery } from '@/server/validation/admin'

// GET /api/admin/reports/summary?from=2026-11-01&to=2026-11-30&branchId= (defaults to today, London time)
// → orders, gross/refunded/net revenue (pence), average order, by status / fulfilment / payment method.
export const GET = adminRoute('reports:view', async ({ request, meta }) => {
  const q = parseQuery(request, reportRangeQuery)
  return salesSummary(meta.actor, localDateRange(q.from, q.to), q.branchId)
})
