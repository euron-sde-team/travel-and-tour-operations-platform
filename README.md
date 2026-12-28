# Travel & Tour Operations Platform

A full-stack operations platform for travel agencies: design packages and
multi-day itineraries, publish fixed-date departures, generate customer-specific
quotations, convert accepted proposals into bookings, coordinate supplier
services, record payments, and run departures — manifests, rooming lists and
vouchers included.

- **Backend:** Express + Node + TypeScript
- **Database:** Postgres 16 (Docker container, database only)
- **Frontend:** React + TypeScript + Tailwind CSS (Vite)
- **Everything runs locally.** No external API keys or services are required.

## Table of contents

- [Screenshots](#screenshots)
- [Quickstart](#quickstart)
- [Demo accounts](#demo-accounts)
- [What it does](#what-it-does)
- [Roles and permissions](#roles-and-permissions)
- [Project structure](#project-structure)
- [API overview](#api-overview)
- [Tests](#tests)
- [Design decisions](#design-decisions)
- [Built with Euron Code](#built-with-euron-code)
- [Contributing](#contributing)
- [License](#license)

## Screenshots

![Login](docs/screenshots/01-login.png)

![Tour packages](docs/screenshots/02-packages.png)

![Quote wizard](docs/screenshots/03-quote-wizard.png)

![Quotations](docs/screenshots/04-quotations.png)

![Booking detail](docs/screenshots/05-booking-detail.png)

![Finance dashboard](docs/screenshots/06-finance.png)

## Quickstart

Prerequisites: Node ≥ 20, npm, Docker.

```bash
cp .env.example .env            # then set a real JWT_SECRET (see below)
docker compose up -d postgres   # start only the database
npm install
npm run db:migrate
npm run db:seed
npm run dev                     # server :4000, web :5173 (proxied /api)
```

Generate a secret for `.env`:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Other commands:

```bash
npm run build        # build both workspaces
npm run start        # run the production server (after a build)
npm test             # server + web tests
```

Environment variables are documented in `.env.example`. The database is the
only external dependency — Docker runs Postgres; nothing else is fetched from
the network at runtime.

## Demo accounts

After `npm run db:seed` (seed data lives in `apps/server/src/db/seed.ts`):

| Email | Password | Role |
| --- | --- | --- |
| `admin@travel.local` | `Admin@12345` | Platform admin |
| `owner@wanderlust.local` | `Owner@12345` | Agency owner |
| `consultant@wanderlust.local` | `Consult@123` | Consultant |
| `ops@wanderlust.local` | `Ops@123456` | Operations |
| `finance@wanderlust.local` | `Finance@123` | Finance |
| `guide@wanderlust.local` | `Guide@12345` | Guide |
| `traveller@example.com` | `Traveller@123` | Traveller |

Users are created only by an admin or agency owner — there is no self sign-up.

## What it does

- **Catalogue** — destinations, suppliers, and packages with day-by-day
  itineraries.
- **Departures** — fixed-date departures with capacity, minimum group size and
  booking cut-off; past dates and passed cut-offs are refused.
- **Quotations** — server-side pricing: base price × travellers, addons,
  markup, discount, tax and deposit percentage. The full price breakdown
  freezes into a snapshot when a quote is accepted, so later catalogue edits
  never change an agreed price.
- **Bookings** — converting an accepted quotation into a booking is atomic:
  capacity is locked with `SELECT ... FOR UPDATE` on the departure row, so
  concurrent bookings cannot oversell seats. Price and cancellation-policy
  snapshots are frozen at conversion.
- **Supplier services** — hotel, transport, activity and guide confirmations
  tracked independently of booking status.
- **Payments** — deposit, instalment and balance recording with overpayment
  refusal; cancelling a booking computes fees and refunds from the frozen
  cancellation policy.
- **Operations** — departure manifests, rooming lists and voucher issuance.
- **Finance** — gross bookings, collections, outstanding, refunds and a
  booking-status breakdown.
- **Traveller portal** — customers see only their own bookings, itineraries
  and vouchers.

## Roles and permissions

Seven roles, all scoped to an organisation (agency). A record belongs to one
organisation; users from another organisation get `404`, not `403`, so they
cannot probe other agencies' data. Platform admins see everything.

| Role | Can do |
| --- | --- |
| `admin` | Everything, across all organisations |
| `agency_owner` | Manage their organisation's catalogue, quotations, bookings, payments and staff |
| `consultant` | Create and manage quotations, bookings and travellers |
| `operations` | Departures, supplier services, manifests, rooming lists, vouchers |
| `finance` | Record and void payments, view finance summary |
| `guide` | View departure manifests for their organisation |
| `traveller` | Accept/reject their own quotations; view only their own bookings and payments |

## Project structure

```
travel-and-tour-operations-platform/
├── docker-compose.yml        Postgres 16 only (dev)
├── package.json              npm workspaces root
├── .env.example              every environment variable
├── docs/
│   ├── ARCHITECTURE.md       module boundaries, state machines, API contract
│   └── screenshots/          README screenshots
├── apps/
│   ├── server/               Express + TypeScript API
│   │   ├── src/
│   │   │   ├── app.ts        route wiring, health endpoint
│   │   │   ├── index.ts      server bootstrap
│   │   │   ├── config.ts     environment parsing (fails fast without JWT_SECRET in prod)
│   │   │   ├── auth/         scrypt passwords, JWT cookie sessions, org scoping
│   │   │   ├── db/           pg pool, numbered migrations, deterministic seed
│   │   │   ├── domain/       pure, unit-tested pricing + cancellation engines
│   │   │   ├── http/         errors, request id, origin guard, validation
│   │   │   ├── routes/       one file per area: auth, catalogue, packages,
│   │   │   │                 departures, quotations, bookings, services,
│   │   │   │                 payments, operations, finance, traveller
│   │   │   └── services/     cross-cutting transactions (booking conversion)
│   │   └── test/             unit, API and concurrency tests (node:test)
│   └── web/                  React + Vite + Tailwind
│       └── src/
│           ├── api.ts        fetch wrapper, shared types
│           ├── auth.tsx      session context
│           ├── components/   shared UI primitives
│           └── pages/        Login, Packages, QuoteWizard, Bookings,
│                             BookingDetail, Departures, Finance, TravellerPortal
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for module boundaries, state
machines, invariants and the full API contract.

## API overview

Base URL `http://localhost:4000`. All requests use the `tt_session` HttpOnly
cookie set at login; mutations are guarded by an Origin check. Money is always
integer minor units (cents).

| Area | Endpoints |
| --- | --- |
| Auth | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/users` |
| Catalogue | `GET/POST /api/destinations`, `GET/POST/PATCH /api/suppliers` |
| Packages | `GET/POST /api/packages`, `GET/PATCH /api/packages/:id`, `PUT /api/packages/:id/days` |
| Departures | `GET/POST /api/departures`, `GET/PATCH /api/departures/:id`, `POST /api/departures/:id/close` |
| Quotations | `GET/POST /api/quotations`, `GET /api/quotations/:id`, `POST /api/quotations/:id/send`, `…/accept`, `…/reject`, `…/convert` |
| Bookings | `GET /api/bookings`, `GET /api/bookings/:id`, `POST /api/bookings/:id/travellers`, `PATCH /api/bookings/:id/status`, `POST /api/bookings/:id/cancel` |
| Supplier services | `GET/POST /api/booking-services`, `GET /api/booking-services/by-booking/:id`, `PATCH /api/booking-services/:id` |
| Payments | `POST /api/payments`, `GET /api/payments/by-booking/:id`, `POST /api/payments/:id/void` |
| Operations | `GET /api/operations/departures/:id/manifest`, `…/rooming`, `…/supplier-board`, `POST/GET /api/operations/bookings/:id/vouchers` |
| Finance | `GET /api/finance/summary`, `GET /api/finance/dashboard` |
| Traveller | `GET /api/traveller/me/bookings`, `GET /api/traveller/me/bookings/:id` |
| Health | `GET /api/health` |

## Tests

```bash
npm run test:unit --workspace=apps/server   # pricing + cancellation engines (node:test)
npm run test --workspace=apps/server        # API + concurrency tests (needs Postgres + seed)
npm run test --workspace=apps/web           # Vitest
npm run build                               # both workspaces
```

The server suite runs against a real Postgres: it covers the quote → accept →
convert flow, idempotent conversion, capacity races for the last seat,
overpayment refusal, cancellation refunds, cross-organisation access, and a
21-case black-box acceptance suite written from the product brief
(`apps/server/test/acceptance.test.ts`).

## Design decisions

- **Money is integer minor units** (cents). All pricing math is integer;
  rounding is half-up and explicit in `apps/server/src/domain/pricing.ts`.
- **Capacity is a database invariant**, not a UI check: conversion takes
  `SELECT ... FOR UPDATE` on the departure row and re-checks seats inside the
  transaction.
- **Snapshots over joins:** accepted quotes and bookings store the full price
  breakdown (and cancellation policy) as JSON. Editing a package price never
  changes an agreed price.
- **Cookie sessions, not localStorage:** JWT in an HttpOnly, SameSite=Lax
  cookie, plus an Origin guard on mutations.
- **Payments are recorded manually** — there is no payment gateway in this
  local build.
- **Local-only:** Postgres is the only dependency, via Docker. No third-party
  API keys, no external services, no file uploads in this build.

## Built with Euron Code

This project was built with **Euron Code**, Euron's AI coding agent:
<https://euron.one/code-agent>. The agent planned the architecture, wrote the
backend, domain engines, frontend and tests, and committed the work in
granular steps as it went.

## Contributing

Issues and pull requests are welcome. Keep changes small and focused, run the
tests for the workspace you touched, and add a test for any bug fix.

## License

MIT © ENGAGESPHERE TECHNOLOGY PRIVATE LIMITED
