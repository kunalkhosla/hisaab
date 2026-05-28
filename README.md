# Hisaab

> Money, between the people you love.

A self-hosted shared-expense tracker for friends and family — simplified
debt graph, multi-currency support, comments, recurring entries, and a PWA
that installs to your home screen. No ads, no paywall.

Origin: my paternal grandmother kept "Badi Mummy ki hisaab wali diary" — a
small ledger for the whole family. This is its digital descendant.

## Features

- Groups + 1:1 expenses
- Five split modes: equal, exact, percent, shares, **by item** (split a
  receipt line-by-line, mark who shared each item)
- **Multi-payer** entries (two people both put down money for one bill)
- Simplified-debt graph (greedy min-cashflow per currency)
- Cash settle-up; cross-group balance aggregation per friend
- Multi-currency with daily FX from `exchangerate.host`
- Activity feed, full-text expense search, default-split shortcuts
- **Recurring entries** with daily / weekly / monthly cadence
- **Comments** per expense
- Insights: monthly trend, category breakdown, paid-vs-share, group totals
  over a windowed range (last 30d / 90d / this year / all time)
- **Custom expense categories** per user
- **Weekly outstanding-balance email** (opt-out)
- **Three themes**: Daadi's-diary heritage (default), Stripe-esque minimal,
  Cash-app playful — chart palette + wordmark adapt per theme
- Mobile-first PWA: install-to-homescreen, offline read of cached groups,
  web push notifications
- Magic-link group invites; Google OAuth (+ a dev-bypass for local)
- CSV export per group

## Stack

- **Next.js 16** (App Router, Server Actions, Turbopack)
- **TypeScript** (strict), **Tailwind 4**
- **Prisma 7** + **PostgreSQL 16** (per-service Postgres)
- **Auth.js v5** — Google OAuth (+ a dev-bypass for local)
- **Recharts** for insights
- **Vitest** (unit) + **Playwright** (e2e, runs in CI)
- **PWA** via `@ducanh2912/next-pwa`
- **Resend** for transactional email (optional)

## Local development

```bash
# One-time setup
brew install postgresql@16
brew services start postgresql@16
createuser -s hisaab && createdb -O hisaab hisaab
psql -d hisaab -c "ALTER USER hisaab WITH PASSWORD 'hisaab_dev';"

cp .env.example .env       # then fill in AUTH_SECRET, Google OAuth, VAPID, …
npm install
npx prisma generate
npx prisma db push
npx tsx scripts/seed-fx-fallback.ts   # seed FX rates so currency conversion works

npm run dev                # http://localhost:3000
```

For local development without setting up Google OAuth, set `AUTH_DEV_BYPASS=1`
in your `.env` — that adds a "sign in as any email" form on `/login`.

## Tests

```bash
npm test                   # vitest unit (33 tests: split, debt, recurrence)
npm run test:e2e           # Playwright (chromium headless)
```

CI gates `build-and-push` on both — see `.github/workflows/build.yml`.

## Deployment

The `deploy/compose.yml` is a generic single-host docker-compose setup. It:

- Pulls `ghcr.io/<your-fork>/hisaab:latest` (built by `.github/workflows/build.yml`)
- Spins up Postgres alongside the app
- Persists Postgres data at `/docker/hisaab/data/postgres/`
- Sources secrets from `/docker/hisaab/.env` (template: `deploy/.env.example`)
- Exposes port `:3000` to host or your reverse proxy

Two cron jobs that run on the host alongside the container:

```cron
# Daily FX rate refresh + recurring-expense materialization
0  6 * * *  docker compose -f /docker/hisaab/compose.yml exec -T hisaab node scripts/update-fx-rates.js
30 0 * * *  docker compose -f /docker/hisaab/compose.yml exec -T hisaab node scripts/generate-recurring.js
# Weekly outstanding-balance digest (Mon 09:00)
0  9 * * 1  docker compose -f /docker/hisaab/compose.yml exec -T hisaab node scripts/send-reminders.js
```

The CI workflow's optional `deploy` job triggers Hostinger's container-update
API when `vars.HOSTINGER_VM_ID` is set in the repo; for any other host, drop
that job and wire your own pull/restart.

## License

MIT. See [LICENSE](LICENSE).
