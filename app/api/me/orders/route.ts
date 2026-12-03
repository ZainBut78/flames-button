import { z } from 'zod'
import { requireUser } from '@/server/auth/session'
import { parseQuery, route } from '@/server/lib/http'
import { listOrdersForUser } from '@/server/services/orders'
import { cursorParam, limitParam } from '@/server/validation/common'

const query = z.object({ cursor: cursorParam, limit: limitParam })

// GET /api/me/orders?cursor=&limit= — newest first, keyset-paginated.
export const GET = route(async (request) => {
  const user = await requireUser()
  return listOrdersForUser(user.id, parseQuery(request, query))
})
