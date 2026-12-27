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
  source uuid REFERENCES trips ON DELETE SET NULL,
  day integer NOT NULL DEFAULT 1,
  started timestamptz NOT NULL DEFAULT now(),
  finished timestamptz
);
ALTER TABLE trips ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT 0;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS planned_start date;
ALTER TABLE trips ADD COLUMN IF NOT EXISTS planned_days integer;
CREATE OR REPLACE FUNCTION bump_trip_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.revision := OLD.revision + 1;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trip_revision ON trips;
CREATE TRIGGER trip_revision BEFORE UPDATE ON trips FOR EACH ROW EXECUTE FUNCTION bump_trip_revision();
CREATE UNIQUE INDEX IF NOT EXISTS one_active_diary ON trips(owner) WHERE status='active';
-- Upgrade existing installations without removing their existing trip data.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='trips'::regclass
    AND conname='trips_source_fkey' AND confdeltype <> 'n') THEN
    ALTER TABLE trips DROP CONSTRAINT trips_source_fkey;
    ALTER TABLE trips ADD CONSTRAINT trips_source_fkey FOREIGN KEY(source)
      REFERENCES trips ON DELETE SET NULL;
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS pins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
  day integer NOT NULL,
  entry jsonb NOT NULL,
  position integer,
  added timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE pins ADD COLUMN IF NOT EXISTS position integer;
CREATE INDEX IF NOT EXISTS diary_pins ON pins(trip, added);
CREATE TABLE IF NOT EXISTS planned_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
  day integer NOT NULL CHECK (day > 0),
  position integer NOT NULL,
  entry jsonb NOT NULL,
  visit_status text NOT NULL DEFAULT 'pending' CHECK (visit_status IN ('pending','visited','skipped')),
  added timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stops_by_day ON planned_stops(trip,day,position);
-- Existing upcoming itineraries used the diary pin table. Preserve their IDs,
-- attribution, edits and optional photos while moving them into the private plan.
UPDATE trips t SET planned_days=greatest(1,coalesce((SELECT max(day) FROM pins WHERE trip=t.id),1))
  WHERE status='draft' AND planned_days IS NULL;
INSERT INTO planned_stops(id,trip,day,position,entry,added)
  SELECT p.id,p.trip,p.day,
    row_number() OVER (PARTITION BY p.trip,p.day ORDER BY p.position NULLS LAST,p.added,p.id),
    p.entry,p.added
  FROM pins p JOIN trips t ON t.id=p.trip WHERE t.status='draft'
  ON CONFLICT(id) DO NOTHING;
DELETE FROM pins p USING trips t,planned_stops s
  WHERE p.trip=t.id AND t.status='draft' AND s.id=p.id AND s.trip=p.trip;
CREATE TABLE IF NOT EXISTS photo_cleanup (
  photo_id text PRIMARY KEY,
  queued_at timestamptz NOT NULL DEFAULT now(),
  retry_after timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS route_points (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trip uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
  latitude double precision NOT NULL,
  longitude double precision NOT NULL
);
-- Historical points have no reliable day, capture time or segment information.
ALTER TABLE route_points ADD COLUMN IF NOT EXISTS day integer;
ALTER TABLE route_points ADD COLUMN IF NOT EXISTS segment uuid;
ALTER TABLE route_points ADD COLUMN IF NOT EXISTS captured_at timestamptz;
ALTER TABLE route_points ADD COLUMN IF NOT EXISTS accuracy_m double precision;
ALTER TABLE route_points ADD COLUMN IF NOT EXISTS sample_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS route_sample_id ON route_points(sample_id) WHERE sample_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS diary_route ON route_points(trip,id);
-- A change on an older client must invalidate the same baseline as an offline client.
CREATE OR REPLACE FUNCTION bump_parent_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    UPDATE trips SET revision=revision+1 WHERE id=OLD.trip;
    RETURN OLD;
  END IF;
  UPDATE trips SET revision=revision+1 WHERE id=NEW.trip;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS pin_revision ON pins;
CREATE TRIGGER pin_revision AFTER INSERT OR UPDATE OR DELETE ON pins
  FOR EACH ROW EXECUTE FUNCTION bump_parent_revision();
DROP TRIGGER IF EXISTS stop_revision ON planned_stops;
CREATE TRIGGER stop_revision AFTER INSERT OR UPDATE OR DELETE ON planned_stops
  FOR EACH ROW EXECUTE FUNCTION bump_parent_revision();
DROP TRIGGER IF EXISTS route_revision ON route_points;
CREATE TRIGGER route_revision AFTER INSERT ON route_points
  FOR EACH ROW EXECUTE FUNCTION bump_parent_revision();
CREATE TABLE IF NOT EXISTS sync_receipts (
  traveller text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  operation uuid NOT NULL,
  trip uuid NOT NULL,
  result jsonb NOT NULL,
  PRIMARY KEY(traveller,operation)
);
CREATE TABLE IF NOT EXISTS helpful (
  traveller text REFERENCES travellers,
  pin uuid REFERENCES pins ON DELETE CASCADE,
  PRIMARY KEY(traveller,pin)
);
CREATE INDEX IF NOT EXISTS votes_by_pin ON helpful(pin);
CREATE INDEX IF NOT EXISTS published_by_owner ON trips(owner) WHERE published;
CREATE TABLE IF NOT EXISTS tip_confirmations (
  traveller text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  pin uuid NOT NULL REFERENCES pins ON DELETE CASCADE,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(traveller,pin)
);
CREATE INDEX IF NOT EXISTS confirmations_by_pin ON tip_confirmations(pin);
-- Retain one notification receipt per reader and tip, even if they withdraw and re-vote.
-- Earlier helpful votes have no trustworthy notification timestamp and are preserved as score only.
CREATE TABLE IF NOT EXISTS helpful_notifications (
  traveller text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  pin uuid NOT NULL REFERENCES pins ON DELETE CASCADE,
  recipient text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  PRIMARY KEY(traveller,pin),
  CHECK (traveller <> recipient)
);
CREATE INDEX IF NOT EXISTS helpful_notifications_recipient ON helpful_notifications(recipient,created_at DESC);
CREATE INDEX IF NOT EXISTS helpful_notifications_unread ON helpful_notifications(recipient) WHERE read_at IS NULL;
CREATE TABLE IF NOT EXISTS recognition_activity (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  author text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  pin uuid NOT NULL REFERENCES pins ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('helpful','confirmation')),
  enabled boolean NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS recognition_activity_actor ON recognition_activity(actor,occurred_at DESC);
CREATE INDEX IF NOT EXISTS recognition_activity_author ON recognition_activity(author,occurred_at DESC) WHERE enabled AND kind='helpful';
CREATE INDEX IF NOT EXISTS recognition_activity_time ON recognition_activity(occurred_at);
CREATE TABLE IF NOT EXISTS recognition_signals (
  kind text NOT NULL,
  subject text NOT NULL,
  details jsonb NOT NULL,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(kind,subject)
);
ALTER TABLE recognition_signals ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE recognition_signals ADD COLUMN IF NOT EXISTS reviewed_by text REFERENCES travellers ON DELETE SET NULL;
ALTER TABLE recognition_signals ADD COLUMN IF NOT EXISTS review_note text;
-- Roles are provisioned by an operator, never by an account profile request.
CREATE TABLE IF NOT EXISTS moderators (
  traveller text PRIMARY KEY REFERENCES travellers ON DELETE CASCADE,
  granted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE pins ADD COLUMN IF NOT EXISTS moderation_state text NOT NULL DEFAULT 'visible'
  CHECK (moderation_state IN ('visible','correction_requested','hidden'));
ALTER TABLE pins ADD COLUMN IF NOT EXISTS moderation_case uuid;
-- A standalone spot reuses the existing entry, photo, recognition and review records.
-- Its backing record is excluded from every diary and itinerary entry point.
ALTER TABLE trips ADD COLUMN IF NOT EXISTS is_spot boolean NOT NULL DEFAULT false CHECK (NOT is_spot OR status='archived');
CREATE TABLE IF NOT EXISTS community_spots (
  pin uuid PRIMARY KEY REFERENCES pins ON DELETE CASCADE,
  source_pin uuid REFERENCES pins ON DELETE SET NULL,
  from_diary boolean NOT NULL DEFAULT false,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  category text NOT NULL CHECK (category IN ('water','waste','transport','local-economy','wildlife','culture','stays','accessibility')),
  search_text text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS one_community_spot_per_pin ON community_spots(source_pin) WHERE source_pin IS NOT NULL;
CREATE INDEX IF NOT EXISTS community_spot_position ON community_spots USING gist (point(longitude,latitude));
CREATE INDEX IF NOT EXISTS community_spot_search ON community_spots USING gin (to_tsvector('simple',search_text));
CREATE INDEX IF NOT EXISTS community_spot_category ON community_spots(category);
CREATE INDEX IF NOT EXISTS community_spot_owner ON trips(owner) WHERE is_spot;
CREATE TABLE IF NOT EXISTS tip_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter text REFERENCES travellers ON DELETE SET NULL,
  author text REFERENCES travellers ON DELETE SET NULL,
  trip uuid REFERENCES trips ON DELETE SET NULL,
  pin uuid REFERENCES pins ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('outdated','correction','misleading','harmful','sensitive')),
  details text NOT NULL,
  reported_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','resolved')),
  decision text CHECK (decision IN ('dismissed','correction_requested','hidden')),
  decision_note text,
  reviewer text REFERENCES travellers ON DELETE SET NULL,
  reviewed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_tip_report ON tip_reports(reporter,pin) WHERE status='pending';
CREATE INDEX IF NOT EXISTS pending_tip_reports ON tip_reports(created_at,id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS tip_reports_reporter ON tip_reports(reporter,created_at DESC);
CREATE INDEX IF NOT EXISTS tip_reports_author ON tip_reports(author,created_at DESC);
CREATE TABLE IF NOT EXISTS tip_appeals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report uuid NOT NULL REFERENCES tip_reports ON DELETE CASCADE,
  appellant text REFERENCES travellers ON DELETE SET NULL,
  details text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected','superseded')),
  decision_note text,
  reviewer text REFERENCES travellers ON DELETE SET NULL,
  reviewed_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_tip_appeal ON tip_appeals(report) WHERE status='pending';
CREATE INDEX IF NOT EXISTS pending_tip_appeals ON tip_appeals(created_at,id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS tip_appeals_appellant ON tip_appeals(appellant,created_at DESC);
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
CREATE TABLE IF NOT EXISTS destinations (
  slug text PRIMARY KEY,
  name text NOT NULL,
  region text NOT NULL,
  country text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('city','village','region','landmark','town')),
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  zoom integer NOT NULL CHECK (zoom BETWEEN 2 AND 19),
  image text,
  featured integer,
  aliases text NOT NULL DEFAULT '',
  guide jsonb NOT NULL DEFAULT '[]',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS destinations_search ON destinations USING gin (to_tsvector('simple',name||' '||region||' '||country||' '||aliases));
CREATE TABLE IF NOT EXISTS saved_entries (
  traveller text REFERENCES travellers ON DELETE CASCADE,
  pin uuid REFERENCES pins ON DELETE CASCADE,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(traveller,pin)
);
CREATE INDEX IF NOT EXISTS saved_entry_order ON saved_entries(traveller,saved_at DESC,pin);
CREATE INDEX IF NOT EXISTS shared_diary_position ON pins USING gist(point((entry->>'lng')::float8,(entry->>'lat')::float8))
  WHERE entry @> '{"shareDirections":true}' AND jsonb_typeof(entry->'lat')='number' AND jsonb_typeof(entry->'lng')='number' AND moderation_state<>'hidden';
-- Private profile information and explicit privacy preferences.
CREATE TABLE IF NOT EXISTS traveller_profiles (
  traveller text PRIMARY KEY REFERENCES travellers ON DELETE CASCADE,
  bio text NOT NULL DEFAULT '',
  interests text[] NOT NULL DEFAULT '{}',
  preferences text NOT NULL DEFAULT '',
  is_public boolean NOT NULL DEFAULT false,
  show_stats boolean NOT NULL DEFAULT false,
  show_followers boolean NOT NULL DEFAULT false,
  show_following boolean NOT NULL DEFAULT false,
  show_preferences boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS personal_visits (
  id uuid PRIMARY KEY,
  traveller text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  city text NOT NULL DEFAULT '',
  region text NOT NULL DEFAULT '',
  country text NOT NULL,
  latitude double precision CHECK(latitude BETWEEN -90 AND 90),
  longitude double precision CHECK(longitude BETWEEN -180 AND 180),
  visited_on date,
  CHECK ((latitude IS NULL) = (longitude IS NULL))
);
CREATE INDEX IF NOT EXISTS personal_visits_owner ON personal_visits(traveller,id);
CREATE TABLE IF NOT EXISTS traveller_blocks (
  blocker text REFERENCES travellers ON DELETE CASCADE,
  blocked text REFERENCES travellers ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(blocker,blocked),
  CHECK(blocker<>blocked)
);
CREATE INDEX IF NOT EXISTS blocks_reverse ON traveller_blocks(blocked,blocker);
CREATE OR REPLACE FUNCTION can_interact(first_id text,second_id text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT NOT EXISTS (SELECT 1 FROM traveller_blocks b WHERE (b.blocker=first_id AND b.blocked=second_id) OR (b.blocker=second_id AND b.blocked=first_id))
$$;
CREATE TABLE IF NOT EXISTS traveller_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  subject text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  reason text NOT NULL CHECK(reason IN ('harassment','spam','impersonation','safety','other')),
  details text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','resolved')),
  reviewer text REFERENCES travellers ON DELETE SET NULL,
  review_note text,
  reviewed_at timestamptz,
  CHECK(reporter<>subject)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_pending_traveller_report ON traveller_reports(reporter,subject) WHERE status='pending';
CREATE TABLE IF NOT EXISTS diary_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
  recipient text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  redeemed_at timestamptz,
  UNIQUE(trip,recipient)
);
CREATE INDEX IF NOT EXISTS diary_link_recipient ON diary_links(recipient,trip);
CREATE TABLE IF NOT EXISTS plan_collaborators (
  trip uuid NOT NULL REFERENCES trips ON DELETE CASCADE,
  traveller text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  role text NOT NULL CHECK(role IN ('viewer','editor')),
  PRIMARY KEY(trip,traveller)
);
CREATE INDEX IF NOT EXISTS collaborator_traveller ON plan_collaborators(traveller,trip);
CREATE TABLE IF NOT EXISTS interaction_feedback (
  traveller text PRIMARY KEY REFERENCES travellers ON DELETE CASCADE,
  comments boolean NOT NULL,
  questions boolean NOT NULL,
  replies boolean NOT NULL,
  notifications text NOT NULL CHECK(notifications IN ('immediate','digest','none')),
  feedback text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS account_deletions (
  account_hash text PRIMARY KEY,
  clerk_id text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  retry_after timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
-- Any publication visibility change invalidates private links. Leaving draft status ends collaboration.
CREATE OR REPLACE FUNCTION revoke_transition_access() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.published IS DISTINCT FROM NEW.published THEN DELETE FROM diary_links WHERE trip=NEW.id; END IF;
  IF OLD.status='draft' AND NEW.status<>'draft' THEN DELETE FROM plan_collaborators WHERE trip=NEW.id; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS revoke_transition_access ON trips;
CREATE TRIGGER revoke_transition_access AFTER UPDATE OF published,status ON trips FOR EACH ROW EXECUTE FUNCTION revoke_transition_access();

-- Bounded diary pages and ordered visible entry previews.
CREATE INDEX IF NOT EXISTS diary_owner_page ON trips(owner,started DESC,id DESC) WHERE NOT is_spot;
CREATE INDEX IF NOT EXISTS diary_public_page ON trips(started DESC,id DESC) WHERE published AND NOT is_spot;
CREATE INDEX IF NOT EXISTS diary_visible_pins_order ON pins(trip,day,position,added,id) WHERE moderation_state<>'hidden';
CREATE INDEX IF NOT EXISTS diary_tip_order ON pins(added DESC,id DESC) WHERE moderation_state<>'hidden' AND btrim(coalesce(entry->>'ethicalNote',''))<>'';
CREATE INDEX IF NOT EXISTS pin_photo_cleanup_lookup ON pins((entry->>'photoId')) WHERE entry ? 'photoId';
CREATE INDEX IF NOT EXISTS stop_photo_cleanup_lookup ON planned_stops((entry->>'photoId')) WHERE entry ? 'photoId';
