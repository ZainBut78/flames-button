import { getCurrentUser } from '@/server/auth/session'
import { AppError } from '@/server/lib/errors'
import { route, zodToAppError } from '@/server/lib/http'
import { RULES, clientIp, enforceRateLimit } from '@/server/lib/rate-limit'
import { placeOrder } from '@/server/services/orders'
import { placeOrderSchema } from '@/server/validation/checkout'

// POST /api/orders — place an order (guest or signed in).
// Send an `Idempotency-Key` header (or `idempotencyKey` in the body); retries with the same key return the same order.
export const POST = route(async (request) => {
  const user = await getCurrentUser()
  enforceRateLimit(RULES.placeOrder, user ? `u:${user.id}` : `ip:${clientIp(request.headers)}`)

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    throw new AppError('VALIDATION', 'Request body must be valid JSON')
  }
  const parsed = placeOrderSchema.safeParse({
    ...body,
    idempotencyKey: body?.idempotencyKey ?? request.headers.get('idempotency-key') ?? undefined,
  })
  if (!parsed.success) throw zodToAppError(parsed.error)

  const order = await placeOrder(parsed.data, user)
  return Response.json(order, { status: 201, headers: { 'Cache-Control': 'no-store' } })
})
