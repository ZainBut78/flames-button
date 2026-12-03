import { route } from '@/server/lib/http'
import { constructStripeEvent, handleStripeEvent } from '@/server/services/payments'

// POST /api/webhooks/stripe — signature-verified, de-duplicated by event id.
// A 5xx makes Stripe retry, which is what we want if processing failed.
export const POST = route(
  async (request) => {
    const raw = await request.text() // the signature is over the RAW body
    const event = constructStripeEvent(raw, request.headers.get('stripe-signature'))
    const outcome = await handleStripeEvent(event)
    return { received: true, outcome }
  },
  { skipOriginCheck: true },
)
