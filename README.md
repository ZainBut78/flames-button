# Flames Burton

Online ordering for Flames Burton, Burton-on-Trent: delivery and collection, card (Stripe) or cash,
order tracking, customer accounts and a full admin panel (live orders board, menu, branches, reports).

**Stack:** Next.js 16 (App Router, Cache Components) · MySQL 8 + Drizzle · Better Auth · Stripe ·
Nodemailer · Tailwind 4 · motion / GSAP.

## Run locally

```bash
cp .env.example .env            # then fill in DATABASE_URL, BETTER_AUTH_SECRET, SEED_ADMIN_*
corepack pnpm install
corepack pnpm db:create && corepack pnpm db:migrate && corepack pnpm db:seed
corepack pnpm dev               # http://localhost:3000 — admin at /admin
```

Checks: `corepack pnpm typecheck`, `corepack pnpm test`, and against a running build `corepack pnpm test:e2e`.

## Docs

- [docs/deploy.md](docs/deploy.md): CI/CD with GitHub Actions to Hostinger Business hosting (flamesburton.uk)
- [docs/backend-runbook.md](docs/backend-runbook.md): setup, API reference, admin panel, launch checklist
- [docs/backend-design.md](docs/backend-design.md): architecture and data model
