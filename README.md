# Travel & Tour Operations Platform

A full-stack operations platform for travel agencies: design packages and
multi-day itineraries, publish departures, generate customer-specific
quotations, convert accepted proposals into bookings, coordinate supplier
services, record payments, and run departures — manifests, rooming lists and
vouchers included.

- **Backend:** Express + Node + TypeScript
- **Database:** Postgres 16 (Docker, database only)
- **Frontend:** React + TypeScript + Tailwind CSS
- **Everything runs locally.** No external API keys or services are required.

## Quickstart

Prerequisites: Node ≥ 20, npm, Docker.

```bash
cp .env.example .env            # then edit JWT_SECRET (see below)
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

Log in as `owner@wanderlust.local` / `Owner@12345` (see the demo account list
in `apps/server/src/db/seed.ts`).

## What it does

- **Catalogue** — destinations, suppliers, packages with day-by-day itineraries.
- **Departures** — fixed-date departures with capacity, min-group size and booking cut-off.
- **Quotations** — server-side pricing (base × travellers, addons, markup, discount, tax, deposit). Prices freeze on accept.
- **Bookings** — convert accepted quotes atomically; capacity is locked with a row lock so concurrent bookings cannot oversell seats. Price and cancellation-policy snapshots are frozen at conversion.
- **Supplier services** — hotel, transport, activity and guide confirmations tracked independently of booking status.
- **Payments** — deposit, instalment and balance recording with overpayment refusal; cancellation computes fees and refunds from the frozen policy.
- **Operations** — departure manifests, rooming lists and voucher issuance.
- **Finance** — collections, outstanding, refunds and booking-status breakdown.
- **Traveller portal** — customers see only their own bookings, itineraries and vouchers.
- **Roles** — admin, agency owner, consultant, operations, guide, finance and traveller, all organisation-scoped.

## Tests

```bash
npm run test:unit --workspace=apps/server   # pricing + cancellation engines (node:test)
npm run test --workspace=apps/server        # API + concurrency tests (needs Postgres + seed)
npm run test --workspace=apps/web           # Vitest
npm run build                               # both workspaces
```

## Architecture

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for module boundaries, state
machines, invariants and the API contract.

## Design decisions

- **Money is integer minor units** (cents). All pricing math is integer; rounding is half-up and explicit in `apps/server/src/domain/pricing.ts`.
- **Capacity is a database invariant**, not a UI check: conversion takes `SELECT ... FOR UPDATE` on the departure row and re-checks seats inside the transaction.
- **Snapshots over joins:** accepted quotes and bookings store the full price breakdown (and cancellation policy) as JSON. Editing a package price never changes an agreed price.
- **Cookie sessions, not localStorage:** JWT in an HttpOnly, SameSite=Lax cookie, plus an Origin guard on mutations.
- **Payments are recorded manually** — there is no payment gateway in this local build.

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
