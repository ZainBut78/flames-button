import { assertCron } from '@/server/lib/cron'
import { route } from '@/server/lib/http'
import { processOutbox } from '@/server/services/email/outbox'

// POST /api/cron/email-outbox — run every minute. Sends due emails, retries failures with backoff.
export const POST = route(
  async (request) => {
    assertCron(request)
    return processOutbox()
  },
  { skipOriginCheck: true },
)
