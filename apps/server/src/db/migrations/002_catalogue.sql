-- 002_catalogue.sql — destinations, suppliers, packages, itinerary days, departures.

CREATE TABLE destinations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id      uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name        text NOT NULL,
  country     text NOT NULL,
  image_url   text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, name)
);

CREATE TYPE supplier_type AS ENUM ('hotel', 'transport', 'activity', 'guide', 'other');

CREATE TABLE suppliers (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id         uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name           text NOT NULL,
  type           supplier_type NOT NULL DEFAULT 'other',
  contact_name   text,
  contact_email  text,
  contact_phone  text,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX suppliers_org_idx ON suppliers (org_id, type);

CREATE TYPE package_status AS ENUM ('draft', 'published', 'archived');

CREATE TABLE packages (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id          uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  destination_id  uuid NOT NULL REFERENCES destinations(id) ON DELETE RESTRICT,
  title           text NOT NULL,
  description     text NOT NULL DEFAULT '',
  duration_days   int NOT NULL CHECK (duration_days > 0),
  base_price_minor int NOT NULL CHECK (base_price_minor >= 0),
  currency        char(3) NOT NULL DEFAULT 'USD',
  status          package_status NOT NULL DEFAULT 'draft',
  inclusions      text[] NOT NULL DEFAULT '{}',
  exclusions      text[] NOT NULL DEFAULT '{}',
  image_url       text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX packages_org_idx ON packages (org_id, status);

CREATE TABLE itinerary_days (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id     uuid NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  day_number     int NOT NULL CHECK (day_number > 0),
  title          text NOT NULL,
  activity       text NOT NULL DEFAULT '',
  location       text NOT NULL DEFAULT '',
  meal_plan      text NOT NULL DEFAULT '',
  accommodation  text NOT NULL DEFAULT '',
  notes          text NOT NULL DEFAULT '',
  UNIQUE (package_id, day_number)
);
CREATE INDEX itinerary_days_package_idx ON itinerary_days (package_id, day_number);

CREATE TYPE departure_status AS ENUM ('open', 'closed', 'cancelled');

CREATE TABLE departures (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id       uuid NOT NULL REFERENCES packages(id) ON DELETE CASCADE,
  org_id           uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  departure_date   date NOT NULL,
  return_date      date NOT NULL CHECK (return_date >= departure_date),
  capacity_seats   int NOT NULL CHECK (capacity_seats > 0),
  min_group_size   int NOT NULL DEFAULT 1 CHECK (min_group_size >= 1),
  cutoff_at        timestamptz NOT NULL,
  status           departure_status NOT NULL DEFAULT 'open',
  base_price_minor int NOT NULL CHECK (base_price_minor >= 0),
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (package_id, departure_date)
);
CREATE INDEX departures_org_idx ON departures (org_id, departure_date);
