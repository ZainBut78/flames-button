import { adminRoute } from '@/server/lib/admin-route'
import { parseQuery } from '@/server/lib/http'
import { localDateRange } from '@/server/lib/time'
import { salesTimeline } from '@/server/services/reports'
import { reportRangeQuery } from '@/server/validation/admin'

// GET /api/admin/reports/timeline?from&to&branchId → sales per day (chart) + per hour of day (peak times).
export const GET = adminRoute('reports:view', async ({ request, meta }) => {
  const q = parseQuery(request, reportRangeQuery)
  return salesTimeline(meta.actor, localDateRange(q.from, q.to), q.branchId)
})
