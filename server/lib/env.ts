import 'server-only'
import { z } from 'zod'

/**
 * Environment variables, validated once on first use.
 *
 * Validation is lazy (not at import time) so `next build` can collect routes
 * without a full production `.env`. Anything optional here disables a feature
 * cleanly instead of crashing: e.g. no SMTP → emails are logged to the console.
 */
const optional = z
  .string()
  .trim()
  .transform((v) => (v === '' ? undefined : v))
  .optional()

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  APP_URL: z.url().default('http://localhost:3000'),

  DATABASE_URL: z.string().startsWith('mysql://', 'DATABASE_URL must be a mysql:// connection string'),
  DB_POOL_LIMIT: z.coerce.number().int().min(1).max(100).default(10),

  BETTER_AUTH_SECRET: z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters'),
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,

  STRIPE_SECRET_KEY: optional,
  STRIPE_WEBHOOK_SECRET: optional,

  SMTP_HOST: optional,
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_USER: optional,
  SMTP_PASS: optional,
  EMAIL_FROM: z.string().default('Flames Burton <orders@example.co.uk>'),

  CRON_SECRET: optional,
  /** Preview demo ratings locally. Ignored unless APP_URL is localhost (see showDemoReviews). */
  SHOW_DEMO_REVIEWS: z.enum(['true', 'false']).default('false'),
})

export type Env = z.infer<typeof schema>

let cached: Env | undefined

export function env(): Env {
  if (cached) return cached
  const parsed = schema.safeParse(process.env)
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n')
    throw new Error(`Invalid environment variables:\n${details}\nSee .env.example.`)
  }
  if (parsed.data.NODE_ENV === 'production') {
    if (!parsed.data.CRON_SECRET) throw new Error('CRON_SECRET is required in production')
    if (parsed.data.STRIPE_SECRET_KEY?.startsWith('sk_live') && !parsed.data.STRIPE_WEBHOOK_SECRET) {
      throw new Error('STRIPE_WEBHOOK_SECRET is required when using live Stripe keys')
    }
  }
  cached = parsed.data
  return cached
}

export const isProduction = () => env().NODE_ENV === 'production'

const PRIVATE_HOST = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/

/** True when the app is configured for a developer's own machine (APP_URL is localhost). */
export const isLocalApp = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(env().APP_URL).hostname)

/**
 * Is this browser Origin allowed to call our state-changing endpoints?
 * Always the site's own origin. While APP_URL is localhost, also a phone/laptop on the
 * same home network (192.168.x.x etc.) so the site can be tested on a real phone.
 * A real deployment (real domain in APP_URL) never allows anything but its own origin.
 */
export function isAllowedOrigin(origin: string): boolean {
  if (origin === new URL(env().APP_URL).origin) return true
  if (!isLocalApp()) return false
  try {
    return PRIVATE_HOST.test(new URL(origin).hostname)
  } catch {
    return false
  }
}

/**
 * Demo ratings may only ever be shown on a developer's own machine: in development,
 * or a local production build with SHOW_DEMO_REVIEWS=true AND a localhost APP_URL.
 * A real deployment can never show them, whatever the flag says (UK DMCC Act 2024).
 */
export function showDemoReviews(): boolean {
  const e = env()
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(e.APP_URL).hostname)
  if (!local) return false
  return e.NODE_ENV !== 'production' || e.SHOW_DEMO_REVIEWS === 'true'
}
