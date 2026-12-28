# Architecture

## Stack

- **Backend:** Express + Node + TypeScript (`apps/server`)
- **Database:** Postgres 16, run locally via Docker (`docker-compose.yml`, DB only)
- **Frontend:** React + TypeScript + Tailwind CSS v4 (`apps/web`, Vite)
- **Auth:** JWT in an HttpOnly, SameSite=Lax cookie; scrypt password hashing; Origin guard on mutations
- **Money:** integer minor units (cents) everywhere. Dates are `DATE` (departure/return); timestamps are UTC `timestamptz`.

## Module boundaries

```
apps/server/src/
  config.ts          Env parsing; fails fast without JWT_SECRET in production.
  db/
    pool.ts          pg Pool + withTransaction (BEGIN/COMMIT/ROLLBACK).
    migrate.ts       Numbered, forward-only SQL migrations in schema_migrations.
    migrations/      001_init, 002_catalogue, 003_bookings.
    seed.ts          Deterministic demo data (truncates, rebuilds).
  domain/            Pure, DB-free engines (unit-tested):
    pricing.ts       priceQuote — base, addons, markup, discount, tax, deposit.
    cancellation.ts  days-before-departure fee tiers and refund calculation.
  services/          Cross-cutting transactions:
    bookings.ts      convertQuotation (capacity lock + idempotency), loadBookingForUser.
  http/              errors.ts (HttpError helpers), middleware.ts (requestId,
                     originGuard, errorHandler), validate.ts (zod parseBody).
  auth/              password.ts (scrypt), session.ts (cookie JWT, requireAuth,
                     requireRole), scoped.ts (org scoping / loadOwned),
                     queryable.ts (pool/client query adapters).
  routes/            One file per area: auth, catalogue, packages, departures,
                     quotations, bookings, services, payments, operations,
                     finance, traveller.
apps/web/src/
  api.ts             Fetch wrapper (credentials, ApiError, shared types).
  auth.tsx           Session context.
  components/ui.tsx  Button, Field, Select, Badge, Card, Notice, Spinner, Money.
  pages/             Login, Packages, QuoteWizard, Bookings, BookingDetail,
                     Departures, Finance, TravellerPortal.
```

Rules: pricing lives only in `domain/pricing.ts`; capacity is enforced only via
the `SELECT ... FOR UPDATE` + seats check in `convertQuotation`; authorization
goes through `loadOwned` / `assertOrgAccess` (org-filtered load, else 404).
Routes parse and validate; services own transactions; the domain is pure.

## State machines

- **Package:** `draft → published → archived` (archived is terminal for edits).
- **Departure:** `open → closed | cancelled`. Closing is irreversible; bookings
  against a closed/cancelled departure are refused at conversion.
- **Quotation:** `draft → sent → accepted | rejected | expired`, then
  `accepted → converted`. Expiry is lazy (checked on read/action).
- **Booking:** `confirmed → in_progress → completed`, or `confirmed → cancelled`.
  Cancellation computes fee + refund from the **frozen** policy snapshot.
- **Booking service:** `requested → confirmed | declined | cancelled` — tracked
  independently from the booking's status.
- **Payment:** `recorded → voided`. Refunds are separate `kind = 'refund'` rows.

## Key invariants (enforced server-side)

1. **Capacity:** conversion locks the departure row (`FOR UPDATE`), counts
   travellers of non-cancelled bookings, and rejects when `taken + requested >
   capacity`. Concurrent conversions cannot oversell.
2. **Price snapshots:** accepted quotations and bookings freeze a full JSON
   breakdown. Catalogue price changes never mutate a quoted or confirmed price.
3. **Overpayment:** a payment is refused when `paid + amount > agreed total`.
4. **Org scoping:** every read/write filters by the caller's `org_id` (admins
   excepted for users); a record in another org returns 404, not 403.
5. **Idempotency:** conversion accepts an `idempotency_key`; replays return the
   original booking.

## Indexes

`departures(package_id, departure_date)`, `quotations(org_id, status)`,
`bookings(org_id, status)`, `bookings(departure_id)`, `payments(booking_id)`,
`booking_services(booking_id, status)`, `travellers(booking_id)`,
`idempotency_keys(key)`, `users(email)` unique.

## API contract

All routes are under `/api`. Errors use `{ error: { code, message } }` with
400/401/403/404/409/422. `GET /api/health` reports database reachability.
Sessions are cookie-based; no bearer tokens are exposed to JavaScript.
