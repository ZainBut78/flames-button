import { z } from 'zod'
import { adminRoute } from '@/server/lib/admin-route'
import { parseQuery } from '@/server/lib/http'
import { listStoreReviewsAdmin } from '@/server/services/store-reviews'
import { cursorParam, limitParam } from '@/server/validation/common'

const query = z.object({ status: z.enum(['pending', 'published', 'hidden']).optional(), cursor: cursorParam, limit: limitParam })

// GET /api/admin/store-reviews?status=pending — the moderation queue (manager+).
export const GET = adminRoute('menu:edit', async ({ request }) => listStoreReviewsAdmin(parseQuery(request, query)))
