# Deploying flamesburton.uk (GitHub Actions → Hostinger Business hosting)

```
push to main ─► GitHub Actions CI: typecheck · unit tests · migrate + seed a throwaway MySQL
                 · build · start the app · end-to-end smoke test
                 │ all green
                 ▼
               main is fast-forwarded to the `production` branch
                 │ Hostinger's GitHub integration watches `production`
                 ▼
               Hostinger: install (pnpm) → `pnpm build` (runs DB migrations first) → restart the app
```

Pull requests run CI only. A red check never reaches the live site, because Hostinger only
deploys the `production` branch and only the pipeline moves it.

## One-time setup in hPanel

### 1. MySQL database
hPanel → **Websites → flamesburton.uk → Databases → MySQL Databases**: create a database and a user.
Note the full names (they look like `u123456789_flames`) and the password. The host is `localhost`.

Connection string (URL-encode special characters in the password, e.g. `@` → `%40`, `#` → `%23`):

```
mysql://u123456789_flames:PASSWORD@localhost:3306/u123456789_flames
```

### 2. Node.js web app
hPanel → **Websites → Add website → Node.js app → Import from GitHub**. Authorise the Hostinger
GitHub app for `ZainBut78/flames-button`, then:

| Setting | Value |
| --- | --- |
| Branch | `production` (the pipeline creates it after the first green run on `main`) |
| Framework / application type | Next.js |
| Node.js version | 24 (22 also works) |
| Package manager | pnpm (detected from `pnpm-lock.yaml`) |
| Build script | `build` |
| Domain | flamesburton.uk |

### 3. Environment variables (same screen, or later under the app's settings)
Add these (you can paste them as `KEY=VALUE` lines or import a file). They are available at build
time and at runtime. **Do not set `NODE_ENV`**: the build needs the dev tools (TypeScript, tsx).

```
APP_URL=https://flamesburton.uk
DATABASE_URL=mysql://u123456789_flames:PASSWORD@localhost:3306/u123456789_flames
DB_POOL_LIMIT=5
BETTER_AUTH_SECRET=<48+ random characters>
CRON_SECRET=<40 random characters>
UPLOAD_DIR=/home/u123456789/domains/flamesburton.uk/storage/uploads
MIGRATE_ON_BUILD=true
SEED_ON_BUILD=true
SEED_ADMIN_EMAIL=<your admin email>
SEED_ADMIN_PASSWORD=<strong password, 10+ characters>
EMAIL_FROM=Flames Burton <orders@flamesburton.uk>
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_USER=orders@flamesburton.uk
SMTP_PASS=<mailbox password>
WHATSAPP_NUMBER=
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=
```

- Make the two secrets with: `node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"`.
- `UPLOAD_DIR`: your real home path is shown in hPanel → File Manager (it starts `/home/u…`).
  It **must be outside** the app's build folder, because Hostinger replaces the app on every deploy
  and photos stored inside it would be deleted.
- **After the first successful deploy, set `SEED_ON_BUILD=false`.** The seed resets the menu, opening
  hours and delivery areas to the defaults in `server/db/data/`, so leaving it on would undo admin edits.
  `MIGRATE_ON_BUILD=true` stays on: it only applies new migrations.

### 4. Domain + SSL
If flamesburton.uk is registered at Hostinger, it is connected when you pick it for the app. If it
is registered somewhere else, point its nameservers to Hostinger (or the A record to the IP hPanel
shows). Then hPanel → **Security → SSL** → install the free SSL certificate.

### 5. Cron jobs (hPanel → Advanced → Cron Jobs)

| Schedule | Command |
| --- | --- |
| every minute (`* * * * *`) | `curl -fsS -X POST -H "Authorization: Bearer <CRON_SECRET>" https://flamesburton.uk/api/cron/email-outbox` |
| every 5 minutes (`*/5 * * * *`) | `curl -fsS -X POST -H "Authorization: Bearer <CRON_SECRET>" https://flamesburton.uk/api/cron/expire-orders` |

### 6. First release
Push to `main` (or GitHub → Actions → CI / CD → Run workflow). When CI is green, the `production`
branch is created and Hostinger builds it. Then open https://flamesburton.uk/admin and sign in
with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`. Finally set `SEED_ON_BUILD=false`.

## Day to day

- **Release:** push or merge to `main`. The site updates a few minutes after CI is green.
- **Logs and build output:** hPanel → the Node.js app → Deployments / Runtime logs.
- **Roll back:** in hPanel redeploy an earlier deployment, or reset `production` to an older commit
  (`git push origin <old-sha>:production --force`) and Hostinger rebuilds it.
- **Backups:** hPanel → Backups (daily, includes the database). Also download the uploads folder
  now and then.

## Things to check on the first deploy

- **Database type:** Hostinger shared hosting may run MariaDB instead of MySQL 8. The app is written
  to work with both (JSON columns parse either way), but watch the first build log for migration errors.
- **Visitor IPs for rate limiting:** the app uses `X-Real-IP` or, failing that, the last
  `X-Forwarded-For` entry that Hostinger's proxy adds. If sign-in ever says "Too many requests" for
  everyone at once, tell the developer. It would mean the proxy sends neither header.
- **Limits on the Business plan:** a request is cut off after 120 s, and install and build each have
  15 minutes. All sites on the plan share 120 processes, and one Next.js app uses about 10.

## Before going live

See `docs/backend-runbook.md` §5: run `db:clear-demo-reviews` (or never run the demo seed in production),
fill in `lib/business.ts`, set up the Stripe webhook `https://flamesburton.uk/api/webhooks/stripe`, add
SPF/DKIM/DMARC for the mail domain (hPanel → Emails → DNS settings), and place one real test order.

Sources: [Hostinger Node.js docs: Next.js](https://docs.hostinger.com/node.js/overview-1/next),
[build settings](https://docs.hostinger.com/node.js/build-settings),
[environment variables](https://docs.hostinger.com/node.js/environment-variables),
[limits](https://www.hostinger.com/support/hostinger-node-js-limits-for-web-and-cloud-plans/).
