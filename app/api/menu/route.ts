import { z } from 'zod'
import { notFound } from '@/server/lib/errors'
import { parseQuery, route } from '@/server/lib/http'
import { listActiveBranches } from '@/server/services/branches'
import { getMenu } from '@/server/services/menu'

const query = z.object({ branch: z.string().trim().max(80).optional() })

// GET /api/menu?branch=<slug> — public, cached in-process and at the browser/CDN for a minute.
export const GET = route(
  async (request) => {
    const { branch } = parseQuery(request, query)
    const slug = branch ?? (await listActiveBranches())[0]?.slug
    if (!slug) throw notFound('Branch')
    const menu = await getMenu(slug)
    if (!menu) throw notFound('Branch')
    return menu
  },
  { cacheControl: 'public, max-age=60, stale-while-revalidate=300' },
)
