import { adminRoute } from '@/server/lib/admin-route'
import { parseQuery } from '@/server/lib/http'
import { listAuditLogs } from '@/server/services/admin-users'
import { auditQuery } from '@/server/validation/admin'

// GET /api/admin/audit-logs?entityType=&entityId=&cursor=&limit= — admin only.
export const GET = adminRoute('audit:view', async ({ request }) => listAuditLogs(parseQuery(request, auditQuery)))
