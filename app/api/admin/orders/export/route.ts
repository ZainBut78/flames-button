import { adminRoute } from '@/server/lib/admin-route'
import { parseQuery } from '@/server/lib/http'
import { localDateRange } from '@/server/lib/time'
import { audit } from '@/server/services/audit'
import { ordersCsvStream } from '@/server/services/reports'
import { db } from '@/server/db/client'
import { reportRangeQuery } from '@/server/validation/admin'

// GET /api/admin/orders/export?from=2026-11-01&to=2026-11-30&branchId= → CSV download (Excel-friendly, £ amounts).
export const GET = adminRoute('reports:view', async ({ request, meta }) => {
  const q = parseQuery(request, reportRangeQuery)
  const range = localDateRange(q.from, q.to)
  const stream = await ordersCsvStream(meta.actor, range, q.branchId)
  // Exports contain customer data — record who took one.
  await audit(db(), { actorUserId: meta.actor.id, action: 'orders.export', entityType: 'report', entityId: `${range.from}..${range.to}`, meta: { branchId: q.branchId ?? null }, ip: meta.ip })
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="flames-burton-orders-${range.from}-to-${range.to}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
})
