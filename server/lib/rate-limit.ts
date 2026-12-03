import 'server-only'
import { AppError } from './errors'

/**
 * Rate limiting behind a small interface.
 *
 * v1 runs as a single Node process on Hostinger, so an in-memory fixed
 * window is correct and fast. If the app is ever scaled to several
 * instances, swap `store` for a Redis implementation — callers don't change.
 */
export interface RateLimitStore {
  /** Increment the counter for `key` and return the count inside the current window. */
  hit(key: string, windowMs: number): { count: number; resetAt: number }
}

class MemoryStore implements RateLimitStore {
  private buckets = new Map<string, { count: number; resetAt: number }>()
  private lastSweep = Date.now()

  hit(key: string, windowMs: number) {
    const now = Date.now()
    if (now - this.lastSweep > 60_000) this.sweep(now)
    const b = this.buckets.get(key)
    if (!b || b.resetAt <= now) {
      const fresh = { count: 1, resetAt: now + windowMs }
      this.buckets.set(key, fresh)
      return fresh
    }
    b.count++
    return b
  }

  private sweep(now: number) {
    for (const [k, b] of this.buckets) if (b.resetAt <= now) this.buckets.delete(k)
    this.lastSweep = now
  }
}

const g = globalThis as unknown as { __fbRateLimit?: RateLimitStore }
const store: RateLimitStore = (g.__fbRateLimit ??= new MemoryStore())

export type RateLimitRule = { name: string; limit: number; windowMs: number }

export const RULES = {
  quote: { name: 'quote', limit: 60, windowMs: 60_000 },
  placeOrder: { name: 'place-order', limit: 8, windowMs: 10 * 60_000 },
  trackOrder: { name: 'track-order', limit: 60, windowMs: 60_000 },
  account: { name: 'account', limit: 30, windowMs: 60_000 },
  review: { name: 'review', limit: 6, windowMs: 60 * 60_000 },
  reviewRead: { name: 'review-read', limit: 120, windowMs: 60_000 },
  /** Per ACCOUNT, across all IPs — stops distributed password guessing. */
  signInPerAccount: { name: 'signin-account', limit: 10, windowMs: 15 * 60_000 },
  resetPerAccount: { name: 'reset-account', limit: 3, windowMs: 60 * 60_000 },
} satisfies Record<string, RateLimitRule>

/** Count a hit; returns whether the limit is exceeded and when to retry. */
export function hitRateLimit(rule: RateLimitRule, identity: string): { limited: boolean; retryAfter: number } {
  const { count, resetAt } = store.hit(`${rule.name}:${identity}`, rule.windowMs)
  return { limited: count > rule.limit, retryAfter: Math.max(1, Math.ceil((resetAt - Date.now()) / 1000)) }
}

/** Throws RATE_LIMITED when `identity` has exceeded `rule`. */
export function enforceRateLimit(rule: RateLimitRule, identity: string) {
  const { limited, retryAfter } = hitRateLimit(rule, identity)
  if (limited) throw new AppError('RATE_LIMITED', 'Too many requests, please try again shortly', { details: { retryAfter } })
}

/** Preferred client-IP header. Our own Nginx (VPS) sets it: `proxy_set_header X-Real-IP $remote_addr;` */
export const CLIENT_IP_HEADER = 'x-real-ip'

/**
 * Client IP for rate limiting.
 *
 * 1. `X-Real-IP` when present (set by our own reverse proxy).
 * 2. Otherwise the LAST `X-Forwarded-For` entry — the address the hosting provider's proxy
 *    (e.g. Hostinger's web server in front of Node.js apps) actually saw. Earlier entries are
 *    ignored on purpose: clients can send X-Forwarded-For themselves, so trusting the first
 *    entry would let anyone dodge rate limits with a fake IP.
 * The app port must never be reachable directly, only through that proxy.
 */
export function clientIp(headers: Headers): string {
  const real = headers.get(CLIENT_IP_HEADER)?.trim()
  if (real) return real
  const last = headers.get('x-forwarded-for')?.split(',').pop()?.trim()
  return last || 'unknown'
}
