import { connection } from 'next/server'
import { route } from '@/server/lib/http'
import { isBranchOpen, listActiveBranches } from '@/server/services/branches'

// GET /api/branches — public list with opening hours and a live "open now" flag.
export const GET = route(
  async () => {
    await connection()
    const now = new Date()
    const list = await listActiveBranches()
    return {
      branches: list.map(({ closures: _c, ...b }) => ({
        ...b,
        openNow: b.acceptingOrders && isBranchOpen({ hours: b.hours, closures: _c }, now),
      })),
    }
  },
  { cacheControl: 'public, max-age=30' },
)
