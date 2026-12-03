# Prompt — Build the Flames Burton backend

> How to use: open Claude Code in this project folder, switch to **Plan mode**, and paste
> everything below the line. Approve the plan, then let it run **one phase at a time**.
> After each phase, review the summary, run the checks yourself, and reply "next phase".

---

You are a senior full-stack engineer building the production backend for **Flames Burton**, a UK
fast-food brand's online ordering site. The frontend (hero, menu, cart) already exists in this repo.
Your job in this task is the **backend only**.

## Source of truth
Read **`docs/backend-design.md`** fully before doing anything. It defines the stack, schema,
auth and RBAC, order state machine, checkout flow, API surface, performance rules and security
checklist. Follow it exactly. If you think something in it is wrong or missing, **stop and tell me**
with a concrete proposal. Don't silently deviate.

## Ground rules
1. **This is Next.js 16** (see `AGENTS.md`). Before writing code that touches a Next.js API, read the
   relevant guide in `node_modules/next/dist/docs/`. At minimum read: route handlers, proxy, caching,
   revalidating, the `use cache` directive, `after`, the authentication guide and the data-security guide.
   Middleware is now `proxy.ts`. Caching uses Cache Components (`'use cache'`, `cacheLife`, `cacheTag`,
   `updateTag`/`revalidateTag`).
2. For **Better Auth, Drizzle, Stripe and Nodemailer**, install the current stable versions and follow
   *their* docs for the installed version. Don't rely on memory for config shapes. Generate Better Auth's
   tables with its own CLI/schema output rather than hand-writing them.
3. Package manager is **pnpm**. Keep TypeScript strict. Set `typescript.ignoreBuildErrors` to `false`
   in `next.config.mjs` and fix any type errors that appear. Remove `@vercel/analytics` (we deploy to Hostinger).
4. **Do not change the frontend's look or behaviour** in this task. Don't touch `components/` or
   `app/page.tsx` except where a later phase explicitly says so.
5. All server code lives in `server/` with `import 'server-only'`. Route Handlers and Server Actions
   stay thin: authenticate → Zod-parse → call a service → map errors.
6. Money is integer **pence** everywhere. Time is stored in UTC and evaluated in `Europe/London`.
7. Never put a network call (Stripe, SMTP) inside a DB transaction. Never trust client prices.
8. Write **Vitest** unit tests for pure logic as you go. Every phase must end with `pnpm build` and
   `pnpm test` passing.
9. No secrets in code. Add each new variable to `.env.example` and validate it at startup in `server/lib/env.ts` (Zod).
10. At the end of **every phase**: list the files you created or changed, the commands I should run to
    verify, and any decision you made. Then **stop and wait** for me to say "next phase".

## Phases

### Phase 0: Plan and setup
- Read the design doc and the Next.js docs listed above. Inspect the existing code (`lib/menu.ts`,
  `components/cart/*`).
- Reply with your implementation plan, the exact packages you'll install, and any questions or
  disagreements with the design doc.
- Add scripts: `db:generate`, `db:migrate`, `db:seed`, `db:studio`, `test`, `typecheck`, `lint` (if configured).
- Create `server/lib/env.ts`, `.env.example`, `drizzle.config.ts` and a Vitest config.
- Make sure `.env*` (except `.env.example`) is in `.gitignore`.

### Phase 1: Database
- Implement the Drizzle schema for **every table in design doc §6**, split into files under
  `server/db/schema/`, with all columns, enums, FKs (with explicit `ON DELETE` behaviour), unique
  constraints and **every composite index listed**. Use `utf8mb4`.
- `server/db/client.ts`: one shared `mysql2` pool (singleton that survives hot reload), `connectionLimit`
  from env (default 10), plus sensible connect and queue timeouts.
- Generate and commit the SQL migration. Show it to me.
- `server/db/seed.ts` (idempotent upserts):
  - one branch ("Flames Burton — Manchester", placeholder address) with opening hours
    11:00–23:00 daily and 3 placeholder delivery zones (fee and min order in pence)
  - the categories and products from `lib/menu.ts`, **converted to GBP pence**
    (use realistic UK prices like £6.49; flag them as placeholders)
  - modifier groups "Make it a meal" (+£2.50), "Spice level" (required, pick 1), "Extras" (max 3)
  - placeholder allergens
  - a first admin user from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` env
- Verify: migration applies to an empty DB, seed runs twice without errors.

### Phase 2: Authentication and authorization
- Better Auth with the Drizzle MySQL adapter. Set up email+password (min length 10), email verification,
  password reset, Google OAuth, DB sessions with cookie cache, and the built-in rate limiting.
  Add the extra user fields (`role`, `phone`, `marketing_opt_in`, `is_banned`). Make sure `role`
  **cannot be set by the client** at sign-up or profile update.
- Mount the handler at `app/api/auth/[...all]/route.ts`.
- `server/auth/session.ts`: `getSession()`, `requireUser()`, `requireRole(...)`, `requireBranchAccess(branchId)`.
- `server/auth/permissions.ts`: the permission matrix from design doc §5 as data plus `can()` / `assertCan()`.
  Unit-test the whole matrix.
- `proxy.ts`: an **optimistic** redirect only (no DB call). No session cookie on `/admin/*` or `/account/*`
  → redirect to sign-in. Real checks stay in services.
- Auth emails (verify, reset) go through the email outbox from Phase 5. For now, stub the sender and
  log to the console in dev.

### Phase 3: Menu, branches and delivery
- `server/lib/money.ts` (format `£`, safe add), `postcode.ts` (normalise and validate UK postcodes,
  extract outward code and sector), `time.ts` (is a branch open at time T in Europe/London, including
  past-midnight slots and closures). Unit-test all three thoroughly, including edge cases like the
  BST/GMT changeover and closing past midnight.
- `server/services/menu.ts`: `getMenu(branchSlug)` returns categories → products → modifier groups →
  modifiers, allergens and availability, built with a fixed small number of queries (no N+1), and cached with
  `'use cache'` + `cacheTag('menu')` + `cacheLife(...)`.
- `server/services/branches.ts` and `delivery.ts` (longest-prefix zone match).
- Routes: `GET /api/menu`, `GET /api/branches`, `GET /api/health`.

### Phase 4: Pricing, checkout and orders
- `server/services/pricing.ts`: a **pure** function from (cart lines, products, modifiers, zone) to
  priced lines and totals, or typed errors. It validates modifier min/max. Give it extensive unit tests.
- `server/services/order-state.ts`: the transition table from design doc §7 with the allowed roles.
  Unit-test every allowed and every forbidden transition.
- `server/services/orders.ts`: `quote()`, `placeOrder()` (exactly the 8 steps in design doc §8.2,
  in one transaction, idempotency key, order_number with collision retry, tracking_token),
  `changeStatus()` (conditional `UPDATE ... WHERE status = ?`, 409 on conflict, history row),
  `getOrderForCustomer()`, `getOrderByTrackingToken()`, `listOrdersForUser()` (keyset pagination).
- Rate limiter interface plus an in-memory implementation, applied to quote and place-order.
- Routes: `POST /api/checkout/quote`, `POST /api/orders` (plus a Server Action wrapper),
  `GET /api/orders/track/[token]`, and the `/api/me/*` endpoints from §11 (including GDPR delete and export).

### Phase 5: Payments and email
- Stripe: create the PaymentIntent outside the transaction with Stripe's idempotency key, then the
  `payments` row. Webhook at `POST /api/webhooks/stripe`: raw body, signature verification,
  `webhook_events` de-duplication, amount/currency check, and the state changes from §8.3. Refunds go
  through a service used by the admin refund route.
- Email: an `email_outbox` service (`enqueue()`), a sender using Nodemailer SMTP from env, and simple
  HTML + text templates: order confirmation, order ready, out for delivery, cancelled/refunded,
  verify email, reset password. Kick off sending with `after()`, with retries via the cron route.
- Cron routes `POST /api/cron/email-outbox` (batch, `FOR UPDATE SKIP LOCKED`, exponential backoff,
  max 5 attempts) and `POST /api/cron/expire-orders`, both protected by `CRON_SECRET`.
- Tell me exactly how to test the webhook locally with the Stripe CLI.

### Phase 6: Admin API
- All `/api/admin/*` routes from design doc §11, each enforcing role **and** branch access in the service layer.
- Orders board: `GET /api/admin/orders?since=` returns only rows changed since a timestamp, for 10 s polling.
- Menu CRUD calls `updateTag('menu')` (or `revalidateTag('menu','max')` from route handlers; check the docs
  for which one applies where).
- Every admin mutation writes `audit_logs`.

### Phase 7: Hardening and handover
- Go through the security checklist in design doc §10 item by item and report ✔ / ✘ for each, with the file that implements it.
- Run `EXPLAIN` on the hot queries (menu, active orders by branch, my orders, admin since-poll) against
  seeded data and show me that each uses the intended index.
- Write `docs/backend-runbook.md`: local setup on Windows (MySQL 8 install or Docker), env setup
  (including a Gmail App Password for dev SMTP), migrate/seed, Stripe CLI, running tests, and the
  Hostinger VPS deploy steps (PM2, Nginx, HTTPS, cron entries, nightly `mysqldump`).
- Final: `pnpm typecheck && pnpm test && pnpm build` all pass. Give me a summary of what's done,
  what's stubbed, and what the frontend needs to call next.

Start with **Phase 0** now.
