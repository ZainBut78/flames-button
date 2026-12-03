import { adminRoute } from '@/server/lib/admin-route'
import { parseQuery } from '@/server/lib/http'
import { localDateRange } from '@/server/lib/time'
import { listOrdersForStaff } from '@/server/services/orders'
import { adminOrdersQuery } from '@/server/validation/admin'

// GET /api/admin/orders
//   Live board:  ?branchId=&status=placed,accepted   then poll ?since=<nextSince> every ~10 s
//   Search:      ?q=FB-7K3QX9 | email | phone | name  &from=2026-11-01&to=2026-11-30 &fulfilment= &paymentMethod=
//   Paging:      ?cursor=<nextCursor>&limit=25
export const GET = adminRoute('orders:view_branch', async ({ request, meta }) => {
  const q = parseQuery(request, adminOrdersQuery)
  const range = q.from || q.to ? localDateRange(q.from, q.to) : null
  return listOrdersForStaff(meta.actor, {
    branchId: q.branchId,
    statuses: q.status,
    since: q.since,
    cursor: q.cursor,
    limit: q.limit,
    q: q.q,
    from: range?.start,
    to: range?.end,
    fulfilment: q.fulfilment,
    paymentMethod: q.paymentMethod,
    expandItems: q.expand === 'items',
  })
})
