# TeeGrid

**The club operating system.** TeeGrid brings the tee sheet, point of sale, CRM, events, waitlist, double-entry club ledger, reporting, and partner booking API into one calm surface.

This repository is a working reference implementation: a Fastify + PostgreSQL multi-tenant backend, a Next.js club app, and a static product showcase with an interactive demo.

**Live showcase:** <https://m0-ar.github.io/teegrid/> · **Source:** <https://github.com/M0-AR/teegrid>

![TeeGrid product tour](preview/assets/teegrid-demo.gif)

## What is inside

| Surface | What it does |
| --- | --- |
| Tee sheet | Courses, tee slots, bookings, check-in, waitlist, dynamic pricing, member/guest windows |
| Point of sale | Green fees, retail, F&B, carts, house accounts, receipts, daily close |
| CRM | Members and guests, tags, lifetime value, rounds, notes, custom fields |
| Events | Tournaments, clinics, leagues, registrations, capacity and waitlist |
| Club ledger | Balanced double-entry postings, trial balance, revenue and VAT reporting |
| Analytics | Revenue, occupancy, bookings, product mix, daily close |
| Settings | Club identity, branding, team roles, automations, workspaces, audit log, integrations |
| Partner API | OAuth refresh-token clients, catalog, tee times, reservations, customers, house and family accounts |
| Experience | Responsive UI, English/Arabic RTL toggle, 3D course map, accessible reduced-motion fallbacks |

## Try the static showcase

The `preview/` directory is a self-contained marketing site and demo. It needs no backend, database, or build step. All data lives in the browser's `localStorage`.

```bash
cd preview
python3 -m http.server 4173
```

Open <http://localhost:4173/>. The live copy is published at <https://m0-ar.github.io/teegrid/> from the root of the `gh-pages` branch.

- **Landing and product tour:** `/`
- **Static demo:** `/demo/dashboard.html`, `/demo/tee-sheet.html`, `/demo/pos.html`, `/demo/customers.html`, `/demo/booking.html`, `/demo/events.html`, `/demo/reports.html`, `/demo/settings.html`
- **Academy and 3D closest-to-the-pin:** sections on the landing page
- **Reset demo data:** open the command palette (`Ctrl/Cmd + K`) and choose **Reset demo data**

The showcase uses local fonts, a local Three.js build, and optimized local media. It does not call the API.

## Run the full app

Requirements: Docker with Compose v2.

```bash
cp .env.example .env
# Set unique JWT_SECRET and COOKIE_SECRET in .env before any non-local use.
make up
make seed
```

Open <http://localhost:3000> and sign in with the seeded club owner:

```text
Club:     riyadh-golf-club
Email:    owner@riyadhgolf.sa
Password: TeeGrid!2026
```

Useful endpoints:

- Web app: <http://localhost:3000>
- API health: <http://localhost:4000/healthz>
- API readiness (database check): <http://localhost:4000/readyz>
- OpenAPI UI: <http://localhost:4000/docs>
- Metrics: <http://localhost:4000/metrics> (in production, set `METRICS_TOKEN` and send `Authorization: Bearer <token>`)

`make up` builds the images, starts PostgreSQL 17 and Redis 7, runs migrations, then starts the API and web app. `make seed` loads the Riyadh Golf Club demo data. The seed is safe to run again.

### Local development without containers for the apps

Start the data services, then run the API and web app natively. The backend reads environment variables from the process, not from `.env`, so export them in your shell.

```bash
docker compose up -d db redis

export DATABASE_ADMIN_URL=postgres://teegrid_admin:teegrid_admin_dev@localhost:5432/teegrid
export APP_DB_PASSWORD=teegrid_app_dev
export DATABASE_URL=postgres://teegrid_app:teegrid_app_dev@localhost:5432/teegrid
export JWT_SECRET="$(openssl rand -hex 32)"
export COOKIE_SECRET="$(openssl rand -hex 32)"

cd backend
npm ci
npm run db:migrate
npm run db:seed
npm run dev
```

In a second terminal:

```bash
cd frontend
npm ci
npm run dev
```

Set the frontend API origin with `NEXT_PUBLIC_API_URL` if it is not `http://localhost:4000`.

## Tests and checks

```bash
make typecheck   # backend + frontend TypeScript
make lint        # backend + frontend ESLint
make test        # backend Vitest suite

# End-to-end (the full stack must be running and seeded)
cd frontend
npm run test:e2e
```

The Playwright suite covers authentication, landing, dashboard, tee sheet, POS, customers, reports, settings, mobile layout, and the Arabic RTL toggle. It signs in through the seeded owner account.

## Architecture

```text
teegrid/
├── backend/                 Fastify API, Drizzle ORM, migrations, seed
│   ├── src/routes/          REST modules + partner API v2
│   ├── src/lib/             ledger, waitlist, idempotency, JWT, audit, dates
│   ├── src/db/              schema, client, migrate, seed
│   └── migrations/          SQL migrations (PostgreSQL)
├── frontend/                Next.js App Router application
│   ├── app/                 landing, login, dashboard, tee sheet, POS, CRM, reports, settings
│   ├── components/          app shell, UI primitives, charts, Three.js course map
│   └── tests/e2e/           Playwright tests
├── preview/                 static showcase and interactive demo
├── docker-compose.yml       PostgreSQL, Redis, migrations, API, web
└── Makefile                 local workflow shortcuts
```

The runtime data path is PostgreSQL. Redis backs login and partner API rate limiting. The API exposes both club-session routes and a partner-facing JSON:API v2 surface.

## Multi-tenancy and security

- **PostgreSQL row-level security.** Requests run inside a transaction that sets `app.tenant_id`; policies isolate every tenant's rows.
- **Session cookies.** Access and refresh tokens are `httpOnly`, `sameSite=lax`, and `secure` in production. Access tokens are short-lived; refresh tokens rotate.
- **Production secret checks.** The API refuses to boot with the development JWT or cookie defaults when `NODE_ENV=production`.
- **HTTP hardening.** Helmet on the API, a strict CORS allowlist, and CSP, frame, referrer, and permissions headers on the Next.js app.
- **Login rate limiting** and structured request logging with secrets redacted.
- **Partner reservation writes support idempotency** through `Idempotency-Key`, with request fingerprints and replay protection.
- **Auditability.** Sensitive operations write to the audit log; the runtime database role cannot update or delete audit rows.
- **Observability.** `/healthz`, `/readyz`, Prometheus `/metrics`, request counters, and latency histograms.

The demo credentials and seed data are for local evaluation only. Replace them, set unique secrets, and review the deployment checklist before exposing an instance to real traffic.

## Partner API

Partner clients authenticate with the refresh-token grant:

```bash
curl -X POST http://localhost:4000/partner_api/v2/oauth/token \
  -H 'content-type: application/x-www-form-urlencoded' \
  -d 'grant_type=refresh_token' \
  -d 'client_id=teegrid-demo' \
  -d 'client_secret=teegrid-demo-secret' \
  -d 'refresh_token=teegrid-demo-refresh-token'
```

The seeded demo client is defined in `backend/src/db/seed.ts`. Partner responses use JSON:API media types. The partner surface covers organizations, courses, player types, products, price overrides, promo codes, deals, tee times, reservations, customers, house accounts, family accounts, payments, statements, and aging reports.

## Container images and releases

Pushing a `v*` tag publishes two images to GHCR with build provenance and SBOM attestations:

```text
ghcr.io/<owner>/<repo>/api:<version>
ghcr.io/<owner>/<repo>/web:<version>
```

The release workflow is in `.github/workflows/release.yml`. It also publishes `sha-*` tags and `latest` for version tags. CI (`.github/workflows/ci.yml`) runs lint, typecheck, backend tests, and a production frontend build on every push and pull request.

See [docs/RELEASE.md](docs/RELEASE.md) for the release steps and attestation verification commands.

The frontend image bakes `NEXT_PUBLIC_API_URL` at build time. Set the repository variable `NEXT_PUBLIC_API_URL` to the public API origin before building a release, or pass it as a build argument when building locally:

```bash
docker build \
  --build-arg NEXT_PUBLIC_API_URL=https://api.example.com \
  -t teegrid-web ./frontend
```

## Static preview media

The showcase's screenshots, tour video, and demo GIF live in `preview/assets/`. The GIF is a 14-second highlight; the full 34-second MP4 and WebM remain available for the tour player. Media is local and committed with the site so the preview can be hosted as plain static files.

## Status

TeeGrid is a demonstration build, not a certified production system. The core flows, tenancy model, ledger, partner API, and UI are implemented and exercised by the test suite. Operational hardening, payment-provider onboarding, compliance review, and the remaining product gaps should be completed before a real club goes live.

## License

TeeGrid is **source-available**, not open source.

- **Noncommercial use** is permitted under the [PolyForm Noncommercial License 1.0.0](LICENSE).
- **Commercial use** — including selling, reselling, hosting as a paid service, or embedding TeeGrid in a commercial product — requires a separate written commercial license. See [COMMERCIAL.md](COMMERCIAL.md).
- Only the copyright holder, M0-AR, may sell or commercially distribute TeeGrid.

Copyright © 2026 M0-AR. See [NOTICE](NOTICE) for the required notice.
