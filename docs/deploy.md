# Deploying flamesburton.uk (GitHub Actions → Hostinger VPS)

```
push to main ─► CI: typecheck · unit tests · migrate+seed a throwaway MySQL · build · end-to-end smoke test
                 │ (all green)
                 ▼
               Deploy: package the commit → scp to VPS → deploy/remote-deploy.sh
                       new release folder · pnpm install · db:migrate · build · switch `current`
                       · pm2 reload · health check (automatic rollback if unhealthy)
```

Pull requests run CI only. Pushes to `main` run CI and then deploy. Nothing deploys if a check fails.

## One-time setup

### 1. VPS (Hostinger → VPS → Ubuntu 24.04, at least 2 GB RAM; the Next.js build needs it)

On your own computer, make a key pair just for GitHub Actions:

```bash
ssh-keygen -t ed25519 -f flamesburton-deploy -N "" -C "github-actions"
```

Copy `deploy/server-setup.sh` to the server and run it as root, passing the **public** key:

```bash
scp deploy/server-setup.sh root@<VPS_IP>:/root/
ssh root@<VPS_IP>
DEPLOY_PUBKEY="$(cat <<'K'
<paste the contents of flamesburton-deploy.pub>
K
)" LE_EMAIL=you@example.com bash /root/server-setup.sh
```

It installs Node 24, pnpm, PM2, MySQL 8, Nginx and Certbot; creates the `deploy` user, the
`/var/www/flamesburton` folders, the database and its user, and `shared/.env` with generated
secrets; adds cron jobs (emails every minute, order expiry every 5 minutes, nightly backups to
`/var/backups/flamesburton`); and gets an HTTPS certificate if DNS already points at the server.

### 2. DNS (wherever flamesburton.uk is registered)

| Type | Name | Value |
| --- | --- | --- |
| A | `@` | `<VPS_IP>` |
| A | `www` | `<VPS_IP>` |

When it resolves (`nslookup flamesburton.uk`), run `server-setup.sh` again to get the certificate.

### 3. Production settings

As root on the server: `nano /var/www/flamesburton/shared/.env`. Fill in at least
`SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. Add SMTP (Hostinger mailbox: `smtp.hostinger.com`,
port 465), Stripe keys and `WHATSAPP_NUMBER` when you have them. After changing `.env`, redeploy
(re-run the workflow) so the build picks it up.

### 4. GitHub secrets

Repo → Settings → Secrets and variables → Actions → New repository secret:

| Secret | Value |
| --- | --- |
| `SSH_HOST` | VPS IP |
| `SSH_USER` | `deploy` |
| `SSH_PRIVATE_KEY` | contents of `flamesburton-deploy` (the private key) |
| `SSH_KNOWN_HOSTS` | output of `ssh-keyscan -H <VPS_IP>` |
| `SSH_PORT` | only if SSH is not on 22 |

Also create the environment **production** (Settings → Environments) if you want deploys to need a
manual approval.

### 5. First deploy

Push to `main` (or Actions → CI / CD → Run workflow). When it is green, seed once:

```bash
ssh deploy@<VPS_IP>
cd /var/www/flamesburton/current && corepack pnpm db:seed
```

Then open https://flamesburton.uk/admin and sign in with the seed admin.

## Day to day

- **Deploy:** merge or push to `main`.
- **Roll back:** `ssh deploy@<VPS_IP>`, then
  `ln -sfn /var/www/flamesburton/releases/<older> /var/www/flamesburton/current && pm2 reload flamesburton`.
  The last 5 releases are kept.
- **Logs:** `pm2 logs flamesburton`. **Status:** `pm2 status`.
- **Backups:** `/var/backups/flamesburton` (14 days). Copy them off the server regularly.

## Before going live

See `docs/backend-runbook.md` §5: clear demo reviews (`corepack pnpm db:clear-demo-reviews`), fill in
`lib/business.ts`, set up the Stripe webhook `https://flamesburton.uk/api/webhooks/stripe`, add SPF/DKIM/DMARC
for the mail domain, and place one real test order.
