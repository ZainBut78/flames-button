'use server'

import { headers } from 'next/headers'
import { getCurrentUser } from '@/server/auth/session'
import { errorBody } from '@/server/lib/http'
import { RULES, clientIp, enforceRateLimit } from '@/server/lib/rate-limit'
import { placeOrder, quote } from '@/server/services/orders'
import { placeOrderSchema, quoteSchema } from '@/server/validation/checkout'

/**
 * Server Action versions of quote / place order for the checkout UI.
 * They return `{ ok, ... }` instead of throwing, so the form can show errors.
 */
export async function quoteAction(input: unknown) {
  try {
    enforceRateLimit(RULES.quote, clientIp(await headers()))
    return { ok: true as const, quote: await quote(quoteSchema.parse(input)) }
  } catch (err) {
    return { ok: false as const, error: errorBody(err) }
  }
}

export async function placeOrderAction(input: unknown) {
  try {
    const user = await getCurrentUser()
    enforceRateLimit(RULES.placeOrder, user ? `u:${user.id}` : `ip:${clientIp(await headers())}`)
    return { ok: true as const, order: await placeOrder(placeOrderSchema.parse(input), user) }
  } catch (err) {
    return { ok: false as const, error: errorBody(err) }
  }
}
