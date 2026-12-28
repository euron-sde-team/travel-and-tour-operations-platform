-- 003_bookings.sql — quotations, bookings, travellers, supplier services,
-- payments, vouchers. Prices are frozen JSON snapshots on accept/convert.

CREATE TYPE quotation_status AS ENUM (
  'draft', 'sent', 'accepted', 'rejected', 'expired', 'converted'
);

CREATE TABLE quotations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id           uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  package_id       uuid NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
  departure_id     uuid REFERENCES departures(id) ON DELETE RESTRICT,
  customer_name    text NOT NULL,
  customer_email   text NOT NULL,
  travellers       int NOT NULL CHECK (travellers > 0),
  adults           int NOT NULL CHECK (adults >= 0),
  children         int NOT NULL CHECK (children >= 0),
  rooms            int NOT NULL CHECK (rooms > 0),
  addons           jsonb NOT NULL DEFAULT '[]'::jsonb,
  markup_pct       numeric(6,2) NOT NULL DEFAULT 0 CHECK (markup_pct >= 0),
  discount_pct     numeric(6,2) NOT NULL DEFAULT 0 CHECK (discount_pct >= 0 AND discount_pct <= 100),
  tax_pct          numeric(6,2) NOT NULL DEFAULT 0 CHECK (tax_pct >= 0),
  price_snapshot   jsonb,
  status           quotation_status NOT NULL DEFAULT 'draft',
  valid_until      date,
  accepted_at      timestamptz,
  created_by       uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (adults + children = travellers)
);

CREATE TYPE booking_status AS ENUM ('confirmed', 'in_progress', 'completed', 'cancelled');

CREATE TABLE bookings (
  id                            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id                        uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  quotation_id                  uuid NOT NULL UNIQUE REFERENCES quotations(id) ON DELETE RESTRICT,
  reference                     text NOT NULL UNIQUE,
  customer_name                 text NOT NULL,
  customer_email                text NOT NULL,
  departure_id                  uuid NOT NULL REFERENCES departures(id) ON DELETE RESTRICT,
  travellers                    int NOT NULL CHECK (travellers > 0),
  adults                        int NOT NULL CHECK (adults >= 0),
  children                      int NOT NULL CHECK (children >= 0),
  rooms                         int NOT NULL CHECK (rooms > 0),
  price_snapshot                jsonb NOT NULL,
  cancellation_policy_snapshot  jsonb NOT NULL,
  status                        booking_status NOT NULL DEFAULT 'confirmed',
  created_at                    timestamptz NOT NULL DEFAULT now(),
  updated_at                    timestamptz NOT NULL DEFAULT now(),
  CHECK (adults + children = travellers)
);
CREATE INDEX bookings_org_idx ON bookings (org_id, created_at DESC);
CREATE INDEX bookings_departure_idx ON bookings (departure_id, status);

CREATE TABLE travellers (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id             uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  full_name              text NOT NULL,
  email                  text,
  phone                  text,
  date_of_birth          date,
  passport_number        text,
  emergency_contact_name text NOT NULL DEFAULT '',
  emergency_contact_phone text NOT NULL DEFAULT '',
  created_at             timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX travellers_booking_idx ON travellers (booking_id);

CREATE TYPE service_type AS ENUM ('hotel', 'transport', 'activity', 'guide');
CREATE TYPE service_status AS ENUM ('requested', 'confirmed', 'unconfirmed', 'cancelled');

CREATE TABLE booking_services (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id        uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  departure_id      uuid REFERENCES departures(id) ON DELETE SET NULL,
  service_type      service_type NOT NULL,
  supplier_id       uuid REFERENCES suppliers(id) ON DELETE SET NULL,
  description       text NOT NULL,
  service_date      date,
  quantity          int NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_cost_minor   int NOT NULL DEFAULT 0 CHECK (unit_cost_minor >= 0),
  total_cost_minor  int NOT NULL DEFAULT 0 CHECK (total_cost_minor >= 0),
  status            service_status NOT NULL DEFAULT 'requested',
  supplier_reference text,
  confirmed_at      timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_services_booking_idx ON booking_services (booking_id, status);

CREATE TYPE payment_kind AS ENUM ('deposit', 'instalment', 'balance', 'refund');
CREATE TYPE payment_status AS ENUM ('recorded', 'voided');

CREATE TABLE payments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id   uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  kind         payment_kind NOT NULL,
  -- refunds are stored negative; all other kinds positive
  amount_minor int NOT NULL CHECK (amount_minor <> 0),
  method       text NOT NULL DEFAULT 'cash',
  status       payment_status NOT NULL DEFAULT 'recorded',
  recorded_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  note         text NOT NULL DEFAULT '',
  recorded_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (kind = 'refund' AND amount_minor < 0) OR
    (kind <> 'refund' AND amount_minor > 0)
  )
);
CREATE INDEX payments_booking_idx ON payments (booking_id, recorded_at);

CREATE TYPE voucher_status AS ENUM ('issued', 'voided');

CREATE TABLE vouchers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id    uuid NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  service_id    uuid NOT NULL REFERENCES booking_services(id) ON DELETE CASCADE,
  voucher_code  text NOT NULL UNIQUE,
  status        voucher_status NOT NULL DEFAULT 'issued',
  issued_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  issued_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX vouchers_booking_idx ON vouchers (booking_id);
