import { adminRoute } from '@/server/lib/admin-route'
import { parseQuery } from '@/server/lib/http'
import { listEmails } from '@/server/services/admin-emails'
import { emailsQuery } from '@/server/validation/admin'

// GET /api/admin/emails?status=failed&to=alice@&cursor=&limit= — outbox for support (admin only).
export const GET = adminRoute('emails:manage', async ({ request }) => listEmails(parseQuery(request, emailsQuery)))
