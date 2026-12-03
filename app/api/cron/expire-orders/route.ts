import { assertCron } from '@/server/lib/cron'
import { route } from '@/server/lib/http'
import { expireStalePendingOrders } from '@/server/services/orders'

// POST /api/cron/expire-orders — run every 5 minutes. Expires card orders left unpaid for 30 minutes.
export const POST = route(
  async (request) => {
    assertCron(request)
    return expireStalePendingOrders()
  },
  { skipOriginCheck: true },
)
