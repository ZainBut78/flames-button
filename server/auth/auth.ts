import 'server-only'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { eq } from 'drizzle-orm'
import { inviteContext } from './invite-context'
import { CLIENT_IP_HEADER, RULES, hitRateLimit } from '@/server/lib/rate-limit'
import { nextCookies } from 'better-auth/next-js'
import { db } from '@/server/db/client'
import { accounts, sessions, users, verifications } from '@/server/db/schema/auth'
import { env, isAllowedOrigin, isProduction } from '@/server/lib/env'
import { enqueueEmail, kickOutbox } from '@/server/services/email/outbox'

function createAuth() {
  const e = env()
  const google =
    e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: e.GOOGLE_CLIENT_ID, clientSecret: e.GOOGLE_CLIENT_SECRET, prompt: 'select_account' as const } }
      : {}

  return betterAuth({
    appName: 'Flames Burton',
    baseURL: e.APP_URL,
    secret: e.BETTER_AUTH_SECRET,
    // Our own site, plus (only while APP_URL is localhost) a phone on the same home Wi-Fi.
    trustedOrigins: (request) => {
      const origin = request?.headers.get('origin')
      return origin && isAllowedOrigin(origin) ? [e.APP_URL, origin] : [e.APP_URL]
    },
    database: drizzleAdapter(db(), {
      provider: 'mysql',
      schema: { user: users, session: sessions, account: accounts, verification: verifications },
      transaction: true,
    }),

    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      autoSignIn: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        const template = inviteContext.getStore()?.invite ? 'staff_invite' : 'reset_password'
        await enqueueEmail(db(), { to: user.email, template, payload: { name: user.name, url } })
        kickOutbox()
      },
      // The reset link was delivered to this inbox, so the address is proven.
      onPasswordReset: async ({ user }) => {
        await db().update(users).set({ emailVerified: true }).where(eq(users.id, user.id))
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24,
      sendVerificationEmail: async ({ user, url }) => {
        await enqueueEmail(db(), { to: user.email, template: 'verify_email', payload: { name: user.name, url } })
        kickOutbox()
      },
    },
    socialProviders: google,
    account: {
      accountLinking: { enabled: true, trustedProviders: ['google'] },
    },

    user: {
      additionalFields: {
        // `input: false` — clients can never set these through sign-up or update-user.
        role: { type: 'string', required: false, defaultValue: 'customer', input: false },
        isBanned: { type: 'boolean', required: false, defaultValue: false, input: false },
        phone: { type: 'string', required: false, input: true },
        marketingOptIn: { type: 'boolean', required: false, defaultValue: false, input: true },
      },
    },

    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // refresh expiry at most once a day
      // No cookie cache: every request checks the sessions table (one indexed
      // lookup), so sign-out-everywhere, password reset and bans take effect instantly.
      cookieCache: { enabled: false },
    },

    hooks: {
      // Per-account limits on top of the per-IP ones below.
      before: createAuthMiddleware(async (ctx) => {
        const rule =
          ctx.path === '/sign-in/email' ? RULES.signInPerAccount : ctx.path === '/request-password-reset' ? RULES.resetPerAccount : null
        if (!rule) return
        const email = String((ctx.body as { email?: unknown } | undefined)?.email ?? '').trim().toLowerCase()
        if (!email) return
        const { limited, retryAfter } = hitRateLimit(rule, email)
        if (limited) {
          throw new APIError('TOO_MANY_REQUESTS', {
            message: `Too many attempts for this account. Try again in ${Math.ceil(retryAfter / 60)} minutes.`,
          })
        }
      }),
    },

    rateLimit: {
      enabled: true,
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/sign-up/email': { window: 60 * 10, max: 5 },
        '/request-password-reset': { window: 60 * 10, max: 3 },
        '/forget-password': { window: 60 * 10, max: 3 },
        '/send-verification-email': { window: 60 * 10, max: 3 },
      },
    },

    advanced: {
      useSecureCookies: isProduction(),
      // Only trust the header our Nginx overwrites (X-Forwarded-For is client-forgeable).
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },

    // Must be last: lets Server Actions set auth cookies.
    plugins: [nextCookies()],
  })
}

export type Auth = ReturnType<typeof createAuth>

const g = globalThis as unknown as { __fbAuth?: Auth }

/** Lazily created so `next build` doesn't need secrets or a database. */
export function auth(): Auth {
  return (g.__fbAuth ??= createAuth())
}
