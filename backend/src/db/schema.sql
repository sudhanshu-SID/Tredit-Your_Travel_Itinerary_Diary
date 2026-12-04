CREATE TABLE IF NOT EXISTS travellers (
  id text PRIMARY KEY,
  name text NOT NULL
);
CREATE TABLE IF NOT EXISTS trips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner text NOT NULL REFERENCES travellers,
  title text NOT NULL,
  destination text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived','draft')),
  published boolean NOT NULL DEFAULT false,
  source uuid REFERENCES trips,
  day integer NOT NULL DEFAULT 1,
  started timestamptz NOT NULL DEFAULT now(),
  finished timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_diary ON trips(owner) WHERE status='active';
CREATE TABLE IF NOT EXISTS pins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
  day integer NOT NULL,
  entry jsonb NOT NULL,
  added timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS diary_pins ON pins(trip, added);
CREATE TABLE IF NOT EXISTS route_points (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trip uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS diary_route ON route_points(trip,id);
CREATE TABLE IF NOT EXISTS helpful (
  traveller text REFERENCES travellers,
  pin uuid REFERENCES pins ON DELETE CASCADE,
  PRIMARY KEY(traveller,pin)
);
CREATE INDEX IF NOT EXISTS votes_by_pin ON helpful(pin);
CREATE TABLE IF NOT EXISTS follows (
  traveller text REFERENCES travellers,
  contributor text REFERENCES travellers,
  PRIMARY KEY(traveller,contributor),
  CHECK (traveller <> contributor)
);
CREATE TABLE IF NOT EXISTS bookmarks (
  traveller text REFERENCES travellers,
  trip uuid REFERENCES trips ON DELETE CASCADE,
  PRIMARY KEY(traveller,trip)
);
CREATE TABLE IF NOT EXISTS shares (
  trip uuid REFERENCES trips ON DELETE CASCADE,
  recipient text REFERENCES travellers,
  PRIMARY KEY(trip,recipient)
);
