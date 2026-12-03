# Flames Burton — Backend Runbook

How to run, test and deploy the backend. The design itself is in [backend-design.md](backend-design.md).

> **Windows note:** this folder's name contains a `;` (`f;ame burton`). Windows uses `;` to separate
> PATH entries, so tools like `drizzle-kit` or `vitest` can't be found by name. Every `package.json`
> script therefore calls `node ./node_modules/...` directly. Always run them as `corepack pnpm <script>`.
> Renaming the folder (e.g. `flame-burton`) removes the problem.

---

## 1. Local setup (Windows)

### MySQL 8
Install **one** of these:
- **MySQL Installer** (dev.mysql.com → MySQL Community Downloads → MySQL Installer for Windows):
  choose "Server only", set a root password, keep port 3306.
- **Docker Desktop**:
  `docker run -d --name fb-mysql -p 3306:3306 -e MYSQL_ROOT_PASSWORD=devpass mysql:8.4`

Then create the database:
```sql
CREATE DATABASE flames_burton CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### Environment
```powershell
Copy-Item .env.example .env
```
Fill in at least:
- `DATABASE_URL`, e.g. `mysql://root:devpass@localhost:3306/flames_burton`
- `BETTER_AUTH_SECRET`, generated with:
  `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
- `CRON_SECRET`: any long random string
- `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (10+ characters)

Optional:
- **Gmail SMTP for dev emails**: turn on 2-Step Verification on the Google account, then go to
  Google Account → Security → App passwords and create one. Set `SMTP_HOST=smtp.gmail.com`,
  `SMTP_PORT=465`, `SMTP_USER=<gmail>`, `SMTP_PASS=<16-char app password>`.
  Leave `SMTP_HOST` empty and emails are printed in the terminal instead.
- **Google sign-in**: create an OAuth client in Google Cloud Console with redirect URI
  `http://localhost:3000/api/auth/callback/google`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- **Stripe (test mode)**: set `STRIPE_SECRET_KEY=sk_test_…` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_…`.

### Install, migrate, seed, run
```powershell
corepack pnpm install
corepack pnpm db:create       # creates the database from DATABASE_URL (utf8mb4)
corepack pnpm db:migrate      # applies drizzle/*.sql
corepack pnpm db:seed         # branch, hours, zones, menu (GBP placeholders), admin account
corepack pnpm dev
```
Check `http://localhost:3000/api/health` → `{"status":"ok","db":"ok"}`.

### Schema changes
Edit `server/db/schema/*.ts`, then:
```powershell
corepack pnpm db:generate --name describe_change   # writes a new SQL migration; review it
corepack pnpm db:migrate
```
Commit the generated SQL. Never edit a migration that has already run in production.

### Stripe webhooks locally
Install the Stripe CLI, then:
```powershell
stripe login
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```
Copy the printed `whsec_…` into `STRIPE_WEBHOOK_SECRET` and restart `dev`.
Pay with test card `4242 4242 4242 4242` (any future date, any CVC).
To trigger events by hand: `stripe trigger payment_intent.succeeded`.

### Tests
```powershell
corepack pnpm test        # unit tests: pricing, postcodes, opening hours, order states, permissions
corepack pnpm typecheck
corepack pnpm build
```

End-to-end smoke test (64 checks: auth, roles, checkout, races, ban, rate limits). It needs a
running server and the **dev** database, and cleans up its own `@smoke.test` data:
```powershell
corepack pnpm build; corepack pnpm start     # terminal 1
corepack pnpm test:e2e                       # terminal 2
```
Restart the server between runs: rate-limit counters are kept in memory.

---

## 2. API quick reference

All responses are JSON. Errors always look like `{ "error": { "code", "message", "fields"?, "details"? } }`.
Money is integer **pence** (`649` = £6.49).

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/menu?branch=manchester` | public | cached; categories → products → modifier groups, allergens, availability |
| GET | `/api/branches` | public | hours + `openNow` |
| POST | `/api/checkout/quote` | public | `{ branchId, fulfilment, postcode?, items:[{productId,quantity,modifierIds}] , scheduledFor? }` |
| POST | `/api/orders` | public | quote fields + `idempotencyKey`, `paymentMethod`, `customer{name,email,phone}`, `address?`, `notes?` → `{ orderNumber, status, trackingUrl, clientSecret }` |
| GET | `/api/orders/track/:token` | link holder | guest tracking |
| * | `/api/auth/*` | public | Better Auth: `/sign-up/email`, `/sign-in/email`, `/sign-in/social` (google), `/sign-out`, `/request-password-reset`, `/reset-password`, `/verify-email`, `/get-session` |
| GET/PATCH/DELETE | `/api/me` | signed in | DELETE = GDPR erasure |
| GET | `/api/me/export` | signed in | GDPR data export |
| GET/POST, PATCH/DELETE | `/api/me/addresses`, `/api/me/addresses/:id` | signed in | |
| GET | `/api/me/orders`, `/api/me/orders/:orderNumber` | signed in | keyset `cursor` |
**Admin panel** (staff+ = staff, manager, admin; every route also enforces branch access):

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/api/admin/me` | staff+ | user, `permissions[]`, accessible `branches[]`. The UI uses it to show/hide menus |
| GET | `/api/admin/orders?branchId=&status=` | staff+ | live board; then poll `?since=<nextSince>` every ~10 s |
| GET | `/api/admin/orders?q=&from=&to=&fulfilment=&paymentMethod=` | staff+ | search by order no. / email / phone / name, London dates |
| GET | `/api/admin/orders/:orderNumber` | staff+ | full detail + `nextStatuses` for the buttons |
| PATCH | `/api/admin/orders/:orderNumber/status` | staff+ | `{ to, note? }`; cancel = manager+ |
| POST | `/api/admin/orders/:orderNumber/refund` | manager+ | `{ amountPence?, reason }` |
| GET | `/api/admin/orders/export?from=&to=&branchId=` | manager+ | CSV (Excel-friendly, £), streamed, audit-logged |
| GET | `/api/admin/reports/summary?from=&to=&branchId=` | manager+ | orders, gross/refunds/net, average, by status/fulfilment/payment. Defaults to today |
| GET | `/api/admin/reports/timeline?from=&to=` | manager+ | per day (chart) + per hour of day (peak times) |
| GET | `/api/admin/reports/top-products?from=&to=&limit=` | manager+ | best sellers |
| CRUD | `/api/admin/categories`, `/products`, `/modifier-groups`, `/modifiers` | manager+ | soft delete for categories/products |
| PUT | `/api/admin/categories/reorder` `{ids}`, `/api/admin/products/reorder` `{categoryId, ids}` | manager+ | drag-and-drop order |
| POST | `/api/admin/uploads` (multipart `file`) | manager+ | JPEG/PNG/WebP ≤ 2 MB → `{ url }`. Use it as a product's `imageUrl` |
| GET/PATCH | `/api/admin/branches/:id/availability` | staff+ | sold-out list / toggle `{ productId, isAvailable }` |
| PATCH | `/api/admin/branches/:id/accepting` `{acceptingOrders}` | staff+ | "pause orders" when the kitchen is busy |
| CRUD | `/api/admin/branches`, `…/:id/hours`, `…/:id/closures`, `…/:id/delivery-zones` | manager+ (create branch: admin) | |
| GET | `/api/admin/users?q=&role=`, `/api/admin/users/:id` | admin | list, detail with order stats |
| POST | `/api/admin/users/invite` `{name, email, role, branchIds}` | admin | creates account + emails a "set your password" link |
| POST | `/api/admin/users/:id/password-link` | admin | resend invite / send reset |
| PATCH/PUT | `/api/admin/users/:id/role`, `…/branches`, `…/ban` | admin | |
| GET | `/api/admin/emails?status=&to=`, POST `/api/admin/emails/:id/retry` | admin | outbox for support |
| GET | `/api/admin/audit-logs` | admin | |
| GET | `/uploads/:file` | public | uploaded images, cached forever |
| POST | `/api/reviews` `{productId, rating 1-5, comment?, name?}` | public | 1 rating per item per day per person/device, 6/hour |
| GET | `/api/products/:id/reviews` | public | average, star distribution, latest 12 |
| GET / PATCH | `/api/admin/reviews`, `/api/admin/reviews/:id` `{hidden}` | manager+ | moderation |
| POST | `/api/store-reviews` `{name, rating, comment}` | public (rate limited) | lands as pending |
| GET / PATCH | `/api/admin/store-reviews`, `/api/admin/store-reviews/:id` `{status}` | manager+ | approve / hide |
| POST | `/api/cron/email-outbox`, `/api/cron/expire-orders` | `Bearer CRON_SECRET` | |
| POST | `/api/webhooks/stripe` | Stripe | signature verified |
| GET | `/api/health` | public | uptime check |

### Storefront pages and settings
- Pages: `/` (menu with category drawer + instant search), `/checkout`, `/track/<token>`, `/account`,
  `/about`, `/reviews`, `/policies` (Privacy, Terms, Refunds, Allergens, Cookies), `/sign-in`, `/sign-up`,
  `/forgot-password`, `/reset-password`, plus `/sitemap.xml` and `/robots.txt`. Header search and category
  jumps run entirely in the browser on the menu already loaded.
- **Business facts** (address, phone, hygiene rating, legal name, company number, VAT, ICO number,
  contact email) live in `lib/business.ts`. The empty fields are placeholders: fill them in before launch,
  and have the client (ideally a solicitor) read `/policies` — it is a sensible template, not legal advice.
- **Card payments** appear at checkout only when `STRIPE_SECRET_KEY` **and**
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` are set (the second one at **build** time). Cash works without keys.
- **WhatsApp button:** set `WHATSAPP_NUMBER` in `.env` to a number that is **on WhatsApp** (UK format ok,
  e.g. `07xxx xxxxxx`). Until it is set the shop's public phone is used, and a landline will not work on
  WhatsApp unless the shop has WhatsApp Business on it. The chat opens with the basket pre-filled.
- **Google sign-in** button appears only when `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` were set at
  **build** time. Add the keys, then run `corepack pnpm build` again.
- **Time zone:** every DB connection is pinned to UTC (`SET time_zone = '+00:00'`), so `created_at` defaults
  are UTC whatever the MySQL server's own zone is.

### Ratings and UK law
UK law (DMCC Act 2024, in force April 2025) bans fake consumer reviews. For **local design previews
only**, `corepack pnpm db:demo-reviews` adds ratings flagged `is_demo`. They are shown only when
`APP_URL` is localhost (in development, or with `SHOW_DEMO_REVIEWS=true`), and are **never** shown on a
real domain, whatever the flag says. **Before launch, run `corepack pnpm db:clear-demo-reviews`**, so the
live site starts with real customer ratings only.

### Shop reviews (the `/reviews` page)
Visitors can leave a name, 1–5 stars and a short comment (no links; 2 per person per day; a hidden
honeypot field catches bots). Every website review **starts as "pending" and is only shown after an admin
approves it** in Admin → Reviews, which keeps spam and abuse off the live site.
Google / Foodhub ratings are **not copied in automatically** (both sites forbid scraping, and Cloudflare
blocks it). If the client wants them shown, add them by hand as `source = 'google' | 'foodhub'` rows with
the reviewer's real words and permission, or just link to the Google profile.

The checkout UI can also use the Server Actions in `app/actions/checkout.ts`
(`quoteAction`, `placeOrderAction`), which return `{ ok, ... }` instead of throwing.

---

## 3. Deploying to a Hostinger VPS

> **flamesburton.uk runs on Hostinger Business hosting, not a VPS. Follow [deploy.md](deploy.md).**
> The steps below are kept for a future move to a VPS.

Recommended: a VPS running Ubuntu 24.04 LTS.

1. **Server basics**
   - Create a non-root user. Turn on the firewall with `ufw allow OpenSSH`, `ufw allow 'Nginx Full'`, `ufw enable`.
   - Install Node 24 LTS (NodeSource), then `corepack enable`.
   - Install `nginx`, `certbot` and `python3-certbot-nginx`.
2. **MySQL 8**
   - `apt install mysql-server`, then `mysql_secure_installation`.
   - Create the database (same SQL as above) and a dedicated user that can only use `flames_burton`.
     Never use root from the app.
3. **App**
   - Clone the repo to `/var/www/flames-burton`. Create `.env` with production values:
     `NODE_ENV=production`, `APP_URL=https://flamesburton.uk`, live Stripe keys, SMTP from the
     client's domain, and a strong `BETTER_AUTH_SECRET` and `CRON_SECRET`.
   - Run `corepack pnpm install --frozen-lockfile`, then `corepack pnpm db:migrate`, `corepack pnpm db:seed`
     (first deploy only), then `corepack pnpm build`.
4. **Process manager**
   - `npm i -g pm2`, then `pm2 start "corepack pnpm start" --name flames-burton`.
   - `pm2 save`, then `pm2 startup`.
5. **Nginx reverse proxy** (`/etc/nginx/sites-available/flames-burton`):
   ```nginx
   server {
     server_name yourdomain.co.uk www.yourdomain.co.uk;
     client_max_body_size 3m;   # image uploads are capped at 2 MB by the app
     # Uploaded product images straight from disk (faster than going through Node).
     location /uploads/ {
       alias /var/www/flames-burton/storage/uploads/;
       add_header Cache-Control "public, max-age=31536000, immutable";
       add_header X-Content-Type-Options nosniff;
     }
     location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
     }
   }
   ```
   Enable it, then run `certbot --nginx -d yourdomain.co.uk -d www.yourdomain.co.uk` for HTTPS.
   **`X-Real-IP $remote_addr` is required.** Rate limiting trusts only that header, because
   `X-Forwarded-For` can be forged by clients. Without it, every visitor shares one rate-limit bucket.
   Also keep the app port (3000) closed to the internet with `ufw`, so nobody can skip Nginx and set X-Real-IP themselves.
6. **Cron** (`crontab -e`):
   ```cron
   * * * * *   curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourdomain.co.uk/api/cron/email-outbox  >/dev/null
   */5 * * * * curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://yourdomain.co.uk/api/cron/expire-orders >/dev/null
   0 3 * * *   mysqldump --single-transaction flames_burton | gzip > /var/backups/fb-$(date +\%F).sql.gz
   15 3 * * *  tar czf /var/backups/fb-uploads-$(date +\%F).tgz -C /var/www/flames-burton storage/uploads
   ```
   Uploaded images live in `storage/uploads/`, not in git. Back them up with the database.
   Put the secret in the crontab's environment. Copy backups **off** the server (e.g. rclone to
   cloud storage) and delete ones older than 30 days.
7. **Stripe**: in the Stripe dashboard, add the webhook endpoint `https://yourdomain.co.uk/api/webhooks/stripe`
   with events `payment_intent.succeeded`, `payment_intent.payment_failed` and `charge.refunded`.
   Put its signing secret in `STRIPE_WEBHOOK_SECRET`.
8. **Email deliverability**: send from the client's domain and add the SPF, DKIM and DMARC DNS
   records the mail provider gives you.
9. **Uptime**: point a monitor (e.g. UptimeRobot) at `/api/health`.

**Deploying an update:** `git pull && corepack pnpm install --frozen-lockfile && corepack pnpm db:migrate && corepack pnpm build && pm2 reload flames-burton`

---

## 4. Admin panel (`/admin`)

Sign in with an account whose role is **staff**, **manager** or **admin**. The first admin comes from
`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` when you run `db:seed`; after that, invite everyone else
from Admin → Team & customers (they get an email to set their own password).

| Page | Who | What it does |
| --- | --- | --- |
| Dashboard | manager+ | Sales, orders, average order, refunds for any date range; sales by day; busy hours; best sellers; CSV export |
| Live orders | staff+ | Three columns (New → In the kitchen → Ready). Refreshes every 8 s, optional sound for new orders, big Accept / Start cooking / Mark ready buttons, reject/cancel with a reason (emailed to the customer; paid card orders are refunded automatically), order drawer with print-ticket and refund |
| Order history | staff+ | Search by order number, name, phone or email; filter by date, status, type, payment |
| Menu | manager+ | Categories and items (drag to reorder, photo upload, allergens, on/off), option groups (sizes, sauces, extras) |
| Sold out | staff+ | One switch per item for out-of-stock, per branch |
| Branch settings | manager+ | Contact details, prep time, delivery/collection, weekly opening hours, closed days, delivery areas with fees |
| Reviews | manager+ | Approve or hide website reviews and dish ratings |
| Team & customers | admin | Invite staff, change roles and branches, ban, send password links |
| Email log / Audit log | admin | Retry failed emails; see who changed what |

The top bar has the **Taking orders** switch (pauses online ordering instantly) and, for people with
several branches, a branch picker. Every button is also enforced server-side, so hiding a menu entry is
a convenience, not the security.

---

## 5. What is done, what to do before launch

**Built and tested:** backend (auth, roles, orders, payments, emails, audit), storefront (menu, cart with
options, checkout, tracking, accounts, reviews, about, policies), and the full admin panel above.
**Checks:** 136 unit tests and 114 end-to-end checks pass on MySQL 8 (the end-to-end script must be run
against a freshly started server: it trips the per-account sign-in limit if run twice within 15 minutes).

**Not yet exercised against real services:** Stripe payments/webhooks (needs test keys + Stripe CLI), real
SMTP sending, and Google sign-in (needs an OAuth client).

**Launch checklist for flamesburton.uk**
1. DNS: point the domain's A record (and www) at the VPS; `APP_URL=https://flamesburton.uk`.
2. Follow [deploy.md](deploy.md) (Hostinger Business hosting + GitHub Actions).
3. Run `corepack pnpm db:clear-demo-reviews` so no sample ratings can ever show.
4. Fill in `lib/business.ts` (legal name, company number, VAT, ICO registration, email) and set
   `WHATSAPP_NUMBER`.
5. Check opening hours, delivery areas/fees and prep time in Admin → Branch settings.
6. Stripe live keys + webhook, SMTP from the shop's domain (SPF/DKIM/DMARC), then place a real test order.
7. Have the client read `/policies` (privacy, terms, refunds, allergens, cookies).

**Recommended later:** two-factor auth for admin/manager accounts (Better Auth `twoFactor` plugin);
a printer/Kitchen Display integration; delivery-driver assignment.
