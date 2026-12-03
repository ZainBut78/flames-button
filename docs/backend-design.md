# Flames Burton — Backend Design (v1)

Online food ordering for a UK fast-food brand. Customers order **delivery** or **collection**,
pay by **card (Stripe)** or **cash**, and staff manage orders from an admin panel.

This document is the source of truth for the backend. The frontend (already built: hero, menu,
cart) will be wired to it in a later phase.

---

## 1. Goals and non-goals

**Goals**
- Correct money handling: the server recomputes every price; the client is never trusted.
- Secure auth: email/password + "Continue with Google", email verification, password reset, roles.
- Stays fast under load: indexed queries, cached menu, short transactions, a small connection pool.
- Simple to run on one Hostinger VPS (or Node.js plan): one Next.js process + one MySQL database.
- Multi-branch ready from day one (cheap now, painful to add later).
- UK-ready: GBP, UK postcodes, Europe/London time, the 14 UK allergens, UK GDPR.

**Non-goals for v1** (schema leaves room for them)
- Promo codes / loyalty points, driver app / live GPS tracking, POS or printer integration,
  multi-currency, product variants beyond modifiers.

---

## 2. Tech stack

| Concern | Choice | Why |
|---|---|---|
| Framework | Next.js 16 App Router (already installed) | Route Handlers + Server Actions = backend in the same app |
| Database | MySQL 8, InnoDB, `utf8mb4_unicode_ci` | Available on Hostinger; transactions and row locks |
| ORM | **Drizzle ORM** + `mysql2` (pooled) | Typed, close to SQL, no engine binary, explicit indexes; `drizzle-kit` for migrations |
| Auth | **Better Auth** (Drizzle adapter, MySQL) | Email/password, Google OAuth, email verification, reset, DB sessions, built-in rate limiting; we don't hand-roll crypto |
| Validation | **Zod** | Every input from the network is parsed before use |
| Payments | **Stripe** (Payment Intents + webhooks) | UK standard; cards, Apple Pay, Google Pay |
| Email | **Nodemailer over SMTP** | Gmail app password works for dev; Hostinger SMTP or Resend in production; same code |
| Tests | **Vitest** | Pricing, state machine, postcode logic and permissions are unit-tested |

Next.js 16 notes, which differ from older versions:
- Middleware is now **`proxy.ts`**. Use it for *optimistic* redirects only, never as the real authorization check.
- Caching uses **Cache Components**: `'use cache'` + `cacheLife()` + `cacheTag()`.
  Invalidate with `updateTag()` (in Server Actions) or `revalidateTag(tag, 'max')`.
- Read `node_modules/next/dist/docs/` before writing code.

---

## 3. Architecture

```
Browser ──► Next.js (one Node process, PM2 on Hostinger)
              ├─ app/            pages, Server Actions, Route Handlers (thin)
              ├─ server/         Data Access Layer: services, policies, validation  ('server-only')
              │    ├─ db/        Drizzle schema, pool, migrations, seed
              │    ├─ auth/      Better Auth config, session helpers, permissions
              │    ├─ services/  menu, pricing, delivery, orders, payments, email
              │    └─ lib/       money, postcode, time (Europe/London), ids, errors, rate-limit
              └─ proxy.ts        optimistic redirect for /admin and /account
                     │
                     ├──► MySQL 8 (pool of ~10 connections)
                     ├──► Stripe API + webhook ──► /api/webhooks/stripe
                     └──► SMTP (via email_outbox, sent after the response)
```

**Rules**
1. Route Handlers and Server Actions stay thin: auth check → Zod parse → call a service → map the result.
2. All DB access lives in `server/`, which is marked `import 'server-only'`. No DB calls in components except through services.
3. Authorization is checked **inside every service function that mutates or reads private data**, not only in `proxy.ts`.
4. Services return plain DTOs. Never pass raw DB rows (with hashes or tokens) to the client.
5. Domain errors (`NotFound`, `Forbidden`, `Validation`, `Conflict`, `StoreClosed`, ...) map to consistent JSON:
   `{ error: { code, message, fields? } }`.

---

## 4. Authentication

**Provider:** Better Auth, with its tables in our MySQL DB through the Drizzle adapter.

- **Sign up / sign in:** email + password, minimum 10 characters. Hashing is Better Auth's default (scrypt).
- **Google sign-in:** OAuth. Accounts with the same verified email are linked.
- **Email verification:** sent on sign-up. Required before any staff/manager/admin permission works.
  Customers can order before verifying, since guests can order without an account anyway.
- **Password reset:** emailed link, single-use, expires in 1 hour.
- **Sessions:** stored in the DB, httpOnly + Secure + SameSite=Lax cookie, 30-day rolling expiry.
  Cookie cache is **off**: every request does one indexed session lookup, so sign-out-everywhere,
  password reset and bans take effect instantly.
- **Rate limiting:** Better Auth's built-in per-IP limiter on sign-in (5/min), sign-up, reset and verify,
  plus a **per-account** limit (10 sign-ins per 15 min, 3 resets per hour) against distributed guessing.
  The client IP comes only from `X-Real-IP`, which Nginx sets. `X-Forwarded-For` is never trusted.
- **Guest checkout:** allowed. A guest order stores name, email and phone on the order and is
  tracked through a secret `tracking_token` link. If the guest later signs up with that email,
  past orders can be claimed (v1.1).
- **Admin accounts** are never created through public sign-up. The seed script creates the first
  admin, and admins promote other users.

## 5. Authorization (RBAC)

`users.role` is one of `customer | staff | manager | admin`.
`staff_branches` limits staff and managers to the branches they work at.

| Permission | customer | staff | manager | admin |
|---|:-:|:-:|:-:|:-:|
| Place an order, manage own profile and addresses | ✔ | ✔ | ✔ | ✔ |
| View own orders | ✔ | ✔ | ✔ | ✔ |
| View and update order status (own branches) | | ✔ | ✔ | ✔ |
| Cancel or refund orders (own branches) | | | ✔ | ✔ |
| Toggle product sold-out, pause orders (own branches) | | ✔ | ✔ | ✔ |
| Edit menu, modifiers, prices, upload images | | | ✔ | ✔ |
| Edit branches, hours, delivery zones | | | ✔ (own) | ✔ |
| Reports, CSV export (own branches) | | | ✔ | ✔ |
| Manage users and roles (invite staff), view audit log, email outbox | | | | ✔ |

Implemented as one function `can(user, permission, resource?)` in `server/auth/permissions.ts`,
backed by a permission map. Services call `assertCan(...)`. The matrix is covered by unit tests.

---

## 6. Database schema

Conventions:
- InnoDB, `utf8mb4`.
- Our tables use `BIGINT UNSIGNED AUTO_INCREMENT` primary keys. Better Auth tables use its own
  string IDs; our `user_id` foreign keys are `VARCHAR(36)` to match.
- **Money is stored as integer pence** (`INT UNSIGNED`): `£6.90` → `690`. Never floats or decimals in app code.
- Timestamps are `DATETIME(3)` in **UTC**. Business rules (opening hours) are evaluated in `Europe/London`.
- `created_at` and `updated_at` on every table. Menu rows use `deleted_at` for soft delete,
  because orders reference them historically.
- Orders **snapshot** names and prices, so old orders never change when the menu changes.

### 6.1 Identity (Better Auth core + our columns)

**users**: Better Auth `user` table plus extra fields:
`id VARCHAR(36) PK`, `name`, `email UNIQUE`, `email_verified BOOL`, `image`,
`role ENUM('customer','staff','manager','admin') DEFAULT 'customer'`, `phone VARCHAR(20) NULL`,
`marketing_opt_in BOOL DEFAULT 0`, `is_banned BOOL DEFAULT 0`, `created_at`, `updated_at`.
Index: `(role)`.

**sessions**, **accounts** (password hash and OAuth links), **verifications**: these mirror Better Auth's
core schema for the installed version (1.7, checked against `@better-auth/core` `get-tables`). If Better
Auth is upgraded, re-check them against the new version's schema.

**staff_branches**: `user_id FK`, `branch_id FK`, PK `(user_id, branch_id)`.

**addresses**: `id`, `user_id FK`, `label` (Home/Work), `line1`, `line2 NULL`, `city`,
`postcode` (normalised, e.g. `M14 5TQ`), `instructions NULL`, `is_default BOOL`, timestamps.
Index: `(user_id)`.

### 6.2 Branches and delivery

**branches**: `id`, `slug UNIQUE`, `name`, `phone`, `email`, `line1`, `line2`, `city`, `postcode`,
`lat DECIMAL(9,6) NULL`, `lng NULL`, `is_active`, `accepts_delivery`, `accepts_collection`,
`prep_time_minutes` (default 20), `accepting_orders BOOL` (staff "pause orders" switch), timestamps.

**branch_opening_hours**: `id`, `branch_id FK`, `day_of_week TINYINT` (0=Mon…6=Sun),
`opens_at TIME`, `closes_at TIME` (`closes_at < opens_at` means the slot runs past midnight).
Index: `(branch_id, day_of_week)`.

**branch_closures**: `id`, `branch_id FK`, `date DATE`, `reason`. Unique `(branch_id, date)`.
Used for bank holidays.

**delivery_zones**: `id`, `branch_id FK`, `postcode_prefix VARCHAR(8)` (outward code such as `M14`,
or a sector such as `M14 5`), `fee_pence`, `min_order_pence`, `eta_minutes`, `is_active`.
Unique `(branch_id, postcode_prefix)`. Matching uses the **longest prefix**, so a sector beats a district.

### 6.3 Menu

**categories**: `id`, `slug UNIQUE`, `name`, `sort_order`, `is_active`, `deleted_at`, timestamps.

**products**: `id`, `category_id FK`, `slug UNIQUE`, `name`, `description`, `price_pence`,
`image_url`, `tag NULL` (Bestseller/New/Spicy), `calories NULL`, `is_active`, `sort_order`,
`deleted_at`, timestamps.
Index: `(category_id, is_active, sort_order)`.

**product_allergens**: `product_id FK`, `allergen ENUM(` the 14 UK allergens: celery, cereals_gluten,
crustaceans, eggs, fish, lupin, milk, molluscs, mustard, tree_nuts, peanuts, sesame, soya,
sulphites `)`. PK `(product_id, allergen)`.

**branch_product_overrides**: `branch_id`, `product_id`, `is_available BOOL`. PK `(branch_id, product_id)`.
Used for "sold out at this branch". No row means available.

**modifier_groups**: `id`, `name` (e.g. "Make it a meal", "Spice level", "Extras"), `min_select`,
`max_select`, timestamps. Required = `min_select > 0`.

**modifiers**: `id`, `group_id FK`, `name`, `price_delta_pence` (≥ 0), `is_active`, `sort_order`.
Index: `(group_id, is_active)`.

**product_modifier_groups**: `product_id`, `group_id`, `sort_order`. PK `(product_id, group_id)`.

### 6.4 Orders

**orders**
| column | type | notes |
|---|---|---|
| id | BIGINT PK | internal only |
| order_number | VARCHAR(12) UNIQUE | public, e.g. `FB-7K3QX9`, random Crockford base32, retried on collision |
| tracking_token | CHAR(43) UNIQUE | 32 random bytes, base64url; guest tracking link |
| idempotency_key | VARCHAR(64) UNIQUE | sent by the client per checkout attempt; a double-click doesn't create two orders |
| user_id | VARCHAR(36) NULL FK | NULL = guest |
| branch_id | FK | |
| fulfilment | ENUM('delivery','collection') | |
| status | ENUM (see §7) | |
| payment_method | ENUM('card','cash') | |
| payment_status | ENUM('unpaid','pending','paid','failed','refunded','partially_refunded') | |
| customer_name / customer_email / customer_phone | | snapshot |
| delivery_line1, delivery_line2, delivery_city, delivery_postcode, delivery_instructions | NULL for collection | snapshot |
| subtotal_pence, delivery_fee_pence, discount_pence, total_pence | INT UNSIGNED | `total = subtotal + delivery_fee - discount` |
| customer_notes | VARCHAR(500) NULL | |
| scheduled_for | DATETIME(3) NULL | NULL = ASAP |
| estimated_ready_at | DATETIME(3) | |
| placed_at, accepted_at, ready_at, out_for_delivery_at, completed_at, cancelled_at | DATETIME(3) NULL | |
| cancel_reason | VARCHAR(255) NULL | |
| created_at, updated_at | | |

Indexes, each chosen for a real query. Lists are keyset-paginated on `id` (monotonic), so `id` is the
trailing column:
- `(branch_id, status, id)`: kitchen board "active orders at my branch"
- `(branch_id, updated_at)`: admin polling "what changed since T"
- `(user_id, id)`: "my orders"
- `(customer_email, id)`: support lookup and guest claim
- `(placed_at)`: reports by date range
- `(status, created_at)`: expiry job for stale `pending_payment` orders

**order_items**: `id`, `order_id FK`, `product_id FK NULL` (`ON DELETE SET NULL`), `product_name`,
`unit_price_pence` (base + modifiers), `quantity` (1–50), `line_total_pence`, `notes NULL`.
Index: `(order_id)`.

**order_item_modifiers**: `id`, `order_item_id FK`, `modifier_id NULL`, `group_name`, `modifier_name`,
`price_delta_pence`. Index: `(order_item_id)`.

**order_status_history**: `id`, `order_id FK`, `from_status NULL`, `to_status`,
`changed_by_user_id NULL` (NULL = system or webhook), `note NULL`, `created_at`.
Index: `(order_id, created_at)`.

### 6.5 Payments and integrations

**payments**: `id`, `order_id FK`, `provider ENUM('stripe','cash')`,
`provider_payment_id VARCHAR(255) NULL UNIQUE` (Stripe PaymentIntent id), `amount_pence`,
`currency CHAR(3) DEFAULT 'GBP'`, `status ENUM('pending','succeeded','failed','refunded','partially_refunded')`,
`refunded_pence DEFAULT 0`, `failure_reason NULL`, timestamps. Index: `(order_id)`.

**webhook_events**: `id`, `provider`, `event_id VARCHAR(255)`, `type`, `received_at`, `processed_at NULL`,
`error NULL`. Unique `(provider, event_id)`. Each Stripe event is processed **exactly once**.

**email_outbox**: `id`, `to_email`, `template` (order_confirmation, order_ready, verify_email, reset_password, ...),
`payload JSON`, `status ENUM('pending','sending','sent','failed')`, `attempts`, `last_error NULL`,
`send_after DATETIME(3)`, `sent_at NULL`, timestamps. Index: `(status, send_after)`.

**audit_logs**: `id`, `actor_user_id NULL`, `action` (e.g. `product.update`, `order.refund`, `user.role_change`),
`entity_type`, `entity_id`, `meta JSON`, `ip VARCHAR(45) NULL`, `created_at`. Index: `(entity_type, entity_id)`, `(created_at)`.

---

## 7. Order lifecycle

```
                ┌──────────── card ────────────┐
checkout ──► pending_payment ──(webhook paid)──► placed ──► accepted ──► preparing ──► ready ──┬──► completed          (collection)
                │                         cash ─┘                                             └──► out_for_delivery ──► completed (delivery)
                └──(payment failed / 30 min timeout)──► expired

placed | accepted | preparing  ──► cancelled   (manager/admin; card orders are refunded)
placed                          ──► rejected    (staff: e.g. out of stock, too busy; card refunded)
```

- Transitions are defined in **one table in code** (`server/services/order-state.ts`), with the role
  allowed for each one. Every change writes `order_status_history`, sets the matching `*_at` timestamp,
  and enqueues an email where relevant.
- An update is atomic and race-safe:
  `UPDATE orders SET status=?, updated_at=? WHERE id=? AND status=?`.
  Zero affected rows means someone else changed it first → return `409 Conflict`.

## 8. Checkout flow (the critical path)

1. **Quote** (`POST /api/checkout/quote`): the client sends
   `{ branchId, fulfilment, postcode?, items: [{ productId, quantity, modifierIds[] }] }`.
   The server validates and returns the authoritative line prices, delivery fee, min-order status,
   ETA and any problems. It writes nothing. The cart UI calls it to show real totals.
2. **Place order** (Server Action / `POST /api/orders`) with an `Idempotency-Key`:
   1. Zod-parse the input. Rate-limit by IP and session.
   2. Load the branch → it must be active, `accepting_orders`, and open now (or at `scheduled_for`)
      in Europe/London time. Check that the branch offers the chosen fulfilment.
   3. Delivery: normalise and validate the UK postcode, then find the zone by longest prefix.
      Not found → `OUT_OF_AREA`.
   4. Load all products and modifiers in **one query each** (no N+1). Each must exist, be active, and be
      available at the branch. Modifier groups must satisfy min/max selection.
   5. Compute the totals with the pure `pricing.ts` function (unit-tested). Check the minimum order.
   6. **One DB transaction:** insert the order, items, item modifiers and the first status-history row.
      Cash orders go straight to `placed`; card orders to `pending_payment`.
   7. Card: create a Stripe PaymentIntent (amount = `total_pence`, `currency: 'gbp'`,
      `metadata.order_id`) with Stripe's idempotency key = our key, and store the `payments` row.
      Return `client_secret`. The Stripe call happens **outside** the DB transaction.
   8. Cash: enqueue the confirmation email and return the order number and tracking URL.
3. **Stripe webhook** (`POST /api/webhooks/stripe`): verify the signature on the raw body, then insert
   into `webhook_events` (a duplicate means it's already handled → return 200).
   - `payment_intent.succeeded`: payment → succeeded, order → `placed`, enqueue the email.
   - `payment_intent.payment_failed`: mark failed.
   - `charge.refunded`: update the refund amounts.
   - The amount and currency in the event **must match** the order before it is marked paid.
4. **Expiry:** a cron job marks `pending_payment` orders older than 30 minutes as `expired`.

## 9. Performance and scaling

What keeps it fast, in order of impact:
1. **Menu is cached** with `'use cache'` + `cacheTag('menu')` + `cacheLife('hours')`. Admin menu edits
   call `updateTag('menu')`. The homepage doesn't touch MySQL on most requests.
2. **Every list query has a matching composite index** (§6). No `SELECT *` on hot paths, and no
   `OFFSET` pagination on large tables: use keyset pagination (`WHERE placed_at < ? ORDER BY placed_at DESC LIMIT 25`).
3. **One shared `mysql2` pool** (a singleton, survives dev hot-reload), `connectionLimit` ≈ 10,
   with a queue limit and timeouts. Keep transactions short, and never put network calls (Stripe, SMTP)
   inside a transaction.
4. **Batch reads**: load cart products in one `WHERE id IN (...)`. No queries inside loops.
5. **Side work runs after the response** (emails, audit) with Next's `after()` plus the outbox table,
   so checkout doesn't wait for SMTP. A cron retries failed sends with backoff.
6. **Admin live board** polls `GET /api/admin/orders?since=<updated_at>` every 10 s and only gets changed
   rows (index `(branch_id, updated_at)`). This is cheap and works on any Hostinger plan. It can move
   to SSE later without changing the schema.
7. **Images** are served as static WebP under `/public`, or later from object storage or a CDN. Never stored in MySQL.

Rough capacity: one modest VPS with this design comfortably handles several thousand orders a day
and hundreds of concurrent browsers. The DB won't be the bottleneck at a single restaurant brand's scale.
If it ever is, the next steps are a Redis cache/rate-limiter, a read replica, and a second app instance
behind a load balancer. The schema doesn't change for any of these.

## 10. Security checklist

- Zod on every input. Prices, totals and status always come from the server.
- Authorization inside services (DAL), plus optimistic redirects in `proxy.ts`.
- `server-only` on all server modules. DTOs never expose hashes, tokens or other customers' data.
- Order lookups by `order_number` alone are **staff-only**. Customers use their session (own orders)
  or the `tracking_token` (guest).
- Stripe webhook signature verification, event de-duplication, and an amount check.
- Rate limits: auth (Better Auth), quote and place-order (IP + session), contact forms.
  v1 uses an in-memory limiter behind an interface (single process). Swap in Redis if scaled out.
- Secrets only in env vars, validated at boot by a Zod `env.ts`. `.env.example` is committed, `.env` never is.
- Security headers are already in `next.config.mjs`. Add a CSP later with the frontend.
- Turn **`typescript.ignoreBuildErrors` off**: type errors must fail the build.
- `audit_logs` for every admin action (menu, price, refund, role change).
- UK GDPR: an account deletion endpoint (anonymise the user's orders, delete addresses and sessions),
  a data-export endpoint, and marketing opt-in that defaults to off.
- Logs never contain passwords, tokens, full card data (Stripe handles cards; we never see them),
  or full addresses.

## 11. API surface (v1)

Public
- `GET  /api/menu?branch=slug`: categories → products → modifier groups, allergens, availability (cached)
- `GET  /api/branches`: active branches, hours, open-now flag
- `POST /api/checkout/quote`
- `POST /api/orders`: place an order (`Idempotency-Key` header). Also exposed as a Server Action.
- `GET  /api/orders/track/[token]`: guest tracking (status, items, ETA)
- `POST /api/webhooks/stripe`
- `GET  /api/health`: DB ping, for uptime monitoring
- `/api/auth/*`: Better Auth handler

Customer (session required)
- `GET /api/me`, `PATCH /api/me`, `DELETE /api/me` (GDPR), `GET /api/me/export`
- `GET/POST/PATCH/DELETE /api/me/addresses`
- `GET /api/me/orders` (keyset paginated), `GET /api/me/orders/[orderNumber]`

Staff / manager / admin (role + branch checked)
- `GET   /api/admin/orders?branch=&status=&since=&cursor=`
- `GET   /api/admin/orders/[orderNumber]`
- `PATCH /api/admin/orders/[orderNumber]/status` `{ to, note? }`
- `POST  /api/admin/orders/[orderNumber]/refund` `{ amountPence?, reason }` (manager+)
- CRUD `/api/admin/categories`, `/products`, `/modifier-groups`, `/modifiers` (manager+)
- `PATCH /api/admin/branches/[id]/availability` (sold-out toggle, staff+)
- CRUD `/api/admin/branches`, `/hours`, `/closures`, `/delivery-zones` (manager+)
- `GET /api/admin/users`, `PATCH /api/admin/users/[id]/role` (admin)
- `GET /api/admin/audit-logs` (admin)

Cron (protected by `Authorization: Bearer $CRON_SECRET`; triggered by Hostinger cron / `curl`)
- `POST /api/cron/email-outbox`: send pending emails (batch of 20, `SELECT ... FOR UPDATE SKIP LOCKED`)
- `POST /api/cron/expire-orders`

## 12. Environment variables

```
DATABASE_URL=mysql://user:pass@localhost:3306/flames_burton
BETTER_AUTH_SECRET=            # 32+ random bytes
BETTER_AUTH_URL=http://localhost:3000
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...
SMTP_HOST=smtp.gmail.com       # prod: Hostinger SMTP or Resend
SMTP_PORT=465
SMTP_USER=
SMTP_PASS=                     # Gmail: an App Password, never the real password
EMAIL_FROM="Flames Burton <orders@yourdomain.co.uk>"
CRON_SECRET=
APP_URL=http://localhost:3000
```

Gmail SMTP is fine for development but limited (~500 emails a day, may go to spam).
Production should send from the client's own domain (Hostinger email or Resend) with SPF/DKIM set.

## 13. Folder layout

```
server/
  db/          client.ts  schema/{auth,branches,menu,orders,payments,system}.ts  seed.ts
  auth/        auth.ts (Better Auth)  session.ts (getSession/requireUser/requireRole)  permissions.ts
  services/    menu.ts  branches.ts  delivery.ts  pricing.ts  orders.ts  order-state.ts
               payments.ts  email/{outbox.ts,templates/*}  users.ts  audit.ts
  validation/  zod schemas shared by actions and routes
  lib/         env.ts  money.ts  postcode.ts  time.ts  ids.ts  errors.ts  rate-limit.ts
app/api/...    thin route handlers (see §11)
proxy.ts       optimistic /admin + /account redirects
drizzle/       generated SQL migrations (committed)
drizzle.config.ts
tests/         vitest unit tests
```

## 14. Deployment (Hostinger)

- A **VPS** (recommended) or a plan with Node.js app support. Shared hosting without Node won't run this.
- `next build` → `next start` under **PM2**, behind Nginx with HTTPS (Let's Encrypt).
  Consider `output: 'standalone'`; check the bundled deploying docs first.
- Run MySQL 8 on the VPS or use Hostinger's MySQL. Migrations run on deploy with `drizzle-kit migrate`.
  Take nightly `mysqldump` backups, kept off the server.
- Cron entries (every minute: email outbox; every 5 min: expire orders) call the cron endpoints with `CRON_SECRET`.
- Remove `@vercel/analytics`, which only works on Vercel.
