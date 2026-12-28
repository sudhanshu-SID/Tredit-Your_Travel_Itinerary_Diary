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

-- Immutable initial editorial catalog. Preserve all existing destination edits.
INSERT INTO destinations(slug,name,region,country,kind,latitude,longitude,zoom,image,featured,aliases,guide)
SELECT slug,name,region,country,kind,lat,lng,zoom,image,featured,coalesce(aliases,''),guide
FROM jsonb_to_recordset($catalog$
[
  {
    "slug": "manali",
    "name": "Manali",
    "region": "Himachal Pradesh",
    "country": "India",
    "kind": "town",
    "lat": 32.2396,
    "lng": 77.1887,
    "zoom": 12,
    "featured": 1,
    "image": "https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?w=800&q=80",
    "aliases": "Kullu Old Manali",
    "guide": [
      {
        "title": "Travel through the valley",
        "text": "Check the regional bus connections and group your stops around the town. Bring your rubbish back from nature trails and ask before photographing ceremonies.",
        "source": "https://himachaltourism.gov.in/destination/manali/",
        "sourceName": "Himachal Tourism",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "goa",
    "name": "Goa",
    "region": "Goa",
    "country": "India",
    "kind": "region",
    "lat": 15.2993,
    "lng": 74.124,
    "zoom": 10,
    "featured": 2,
    "image": "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=800&q=80",
    "aliases": "Konkan Palolem Panaji Canacona Margao",
    "guide": [
      {
        "title": "Explore the coast thoughtfully",
        "text": "Consider local bus connections to beach areas. Choose locally run stays, carry a refillable bottle and check where rubbish can be disposed of before leaving the beach.",
        "source": "https://goa-tourism.com/popular-destination/canacona/",
        "sourceName": "Goa Tourism Development Corporation",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "jaipur",
    "name": "Jaipur",
    "region": "Rajasthan",
    "country": "India",
    "kind": "city",
    "lat": 26.9124,
    "lng": 75.7873,
    "zoom": 12,
    "featured": 3,
    "image": "https://images.unsplash.com/photo-1477587458883-47145ed94245?w=800&q=80",
    "aliases": "Pink City Amber Hawa Mahal",
    "guide": [
      {
        "title": "Heritage and local livelihoods",
        "text": "Consider walking connected heritage stops or using local buses. Purchase from local artisans, respect residents and ask venue staff about photography and accessible entrances.",
        "source": "https://www.tourism.rajasthan.gov.in/jaipur.html",
        "sourceName": "Rajasthan Tourism",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "kerala",
    "name": "Kerala",
    "region": "Kerala",
    "country": "India",
    "kind": "region",
    "lat": 10.8505,
    "lng": 76.2711,
    "zoom": 9,
    "featured": 4,
    "image": "https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?w=800&q=80",
    "aliases": "Alappuzha Alleppey Kumarakom backwaters",
    "guide": [
      {
        "title": "Support community-led tourism",
        "text": "Explore the Responsible Tourism Mission's village experiences and locally provided services. Ask accommodation and boat operators how they handle waste and wastewater.",
        "source": "https://www.keralatourism.org/responsible-tourism/",
        "sourceName": "Kerala Responsible Tourism Mission",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "rishikesh",
    "name": "Rishikesh",
    "region": "Uttarakhand",
    "country": "India",
    "kind": "city",
    "lat": 30.0869,
    "lng": 78.2676,
    "zoom": 12,
    "featured": 5,
    "image": "https://images.unsplash.com/photo-1582510003544-4d00b7f74220?w=800&q=80",
    "aliases": "Ganga yoga ashrams",
    "guide": [
      {
        "title": "Respect the river and sacred places",
        "text": "Check train and bus options before your visit. Take your waste with you, ask about customs at ashrams and keep quiet during ceremonies.",
        "source": "https://www.uttarakhandtourism.gov.in/destination/rishikesh",
        "sourceName": "Uttarakhand Tourism",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "ladakh",
    "name": "Ladakh",
    "region": "Ladakh",
    "country": "India",
    "kind": "region",
    "lat": 34.15,
    "lng": 77.58,
    "zoom": 10,
    "featured": 6,
    "image": "https://images.unsplash.com/photo-1537996194471-e657df975ab4?w=800&q=80",
    "aliases": "Leh Nubra Zanskar",
    "guide": [
      {
        "title": "Travel with care in high-altitude areas",
        "text": "Read the official travel advisory before scheduling your itinerary. Allow time for acclimatization as directed, conserve water, leave no litter and respect monastery customs.",
        "source": "https://tourism.ladakh.gov.in/advisory",
        "sourceName": "Ladakh Tourism travel advisory",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "palolem",
    "name": "Palolem",
    "region": "Goa",
    "country": "India",
    "kind": "village",
    "lat": 15.0097,
    "lng": 74.0232,
    "zoom": 14,
    "aliases": "Canacona South Goa Palolem Beach",
    "guide": [
      {
        "title": "Visit the beach respectfully",
        "text": "Check transport from Canacona and Margao before departure. Ask local hosts about refill and waste facilities and leave marine life undisturbed.",
        "source": "https://www.goa.gov.in/places/palolem-beach/",
        "sourceName": "Government of Goa",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "hawa-mahal",
    "name": "Hawa Mahal",
    "region": "Jaipur, Rajasthan",
    "country": "India",
    "kind": "landmark",
    "lat": 26.9239,
    "lng": 75.8267,
    "zoom": 15,
    "aliases": "Palace of Winds Pink City",
    "guide": [
      {
        "title": "Visit the old city on foot or by bus",
        "text": "The official visitor page lists city buses among ways to reach the landmark. Check current visiting details and avoid obstructing shop entrances and pedestrian routes.",
        "source": "https://www.tourism.rajasthan.gov.in/hawa-mahal.html",
        "sourceName": "Rajasthan Tourism",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "alappuzha",
    "name": "Alappuzha",
    "region": "Kerala",
    "country": "India",
    "kind": "city",
    "lat": 9.4981,
    "lng": 76.3388,
    "zoom": 12,
    "aliases": "Alleppey backwaters",
    "guide": [
      {
        "title": "Respect the backwaters",
        "text": "Choose locally operated experiences and ask about waste handling before booking boat trips. Respect the everyday lives of residents on the waterways.",
        "source": "https://www.keralatourism.org/districts/alappuzha/",
        "sourceName": "Kerala Tourism",
        "reviewedOn": "2026-12-21"
      }
    ]
  },
  {
    "slug": "jagatsukh",
    "name": "Jagatsukh",
    "region": "Manali, Himachal Pradesh",
    "country": "India",
    "kind": "village",
    "lat": 32.196,
    "lng": 77.199,
    "zoom": 13,
    "aliases": "Kullu valley",
    "guide": [
      {
        "title": "Visit a village with care",
        "text": "Confirm access and transport locally, ask before entering religious places and support locally run services.",
        "source": "https://himachaltourism.gov.in/destination/manali/",
        "sourceName": "Himachal Tourism",
        "reviewedOn": "2026-12-21"
      }
    ]
  }
]
$catalog$::jsonb) AS d(slug text,name text,region text,country text,kind text,lat float8,lng float8,zoom int,image text,featured int,aliases text,guide jsonb)
ON CONFLICT(slug) DO NOTHING;

ALTER TABLE travellers ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

-- Immutable additional editorial catalog. Preserve all existing destination edits.
INSERT INTO destinations(slug,name,region,country,kind,latitude,longitude,zoom,image,featured,aliases,guide)
SELECT slug,name,region,country,kind,lat,lng,zoom,image,featured,coalesce(aliases,''),guide
FROM jsonb_to_recordset($catalog$
[
{"slug":"agra","name":"Agra","region":"Uttar Pradesh","country":"India","kind":"city","lat":27.1767,"lng":78.0081,"zoom":13,"aliases":"Taj Mahal Agra Fort Mehtab Bagh","guide":[{"title":"Plan for both riverbanks","text":"Allow time to cross the river for Mehtab Bagh. Check monument entry restrictions before packing a large bag and use designated paths in the gardens.","source":"https://agra.nic.in/tourist-places/","sourceName":"Agra District","reviewedOn":"2026-12-28","intro":"The Yamuna links two very different views of Mughal Agra. Explore the red sandstone walls of Agra Fort and look across the river towards the Taj Mahal from Mehtab Bagh.","places":["Taj Mahal","Agra Fort","Mehtab Bagh"]}]},
{"slug":"varanasi","name":"Varanasi","region":"Uttar Pradesh","country":"India","kind":"city","lat":25.3176,"lng":82.9739,"zoom":13,"aliases":"Dashashwamedh Ghat Kashi Vishwanath Temple Sarnath","guide":[{"title":"Respect the rituals at the ghats","text":"Keep the steps clear for worshippers. Avoid photographing funerals or people bathing, and agree on the route and fare before a boat ride.","source":"https://varanasi.nic.in/tourist-places/","sourceName":"Varanasi District","reviewedOn":"2026-12-28","intro":"Steps along the Ganges lead from narrow lanes to riverside shrines and gathering places. Nearby Sarnath offers a quieter look at Buddhist history.","places":["Dashashwamedh Ghat","Kashi Vishwanath Temple","Sarnath"]}]},
{"slug":"mysuru","name":"Mysuru","region":"Karnataka","country":"India","kind":"city","lat":12.2958,"lng":76.6394,"zoom":13,"aliases":"Mysore Mysuru Palace Chamundi Hill Karanji Lake","guide":[{"title":"Pack for palace and temple visits","text":"Wear shoes that are easy to remove. Check the photography rules at each entrance and observe birds at the lake from a distance.","source":"https://mysore.nic.in/en/tourist-places/","sourceName":"Mysuru District","reviewedOn":"2026-12-28","intro":"Mysuru combines royal architecture, hilltop shrines and green spaces. Start at the palace, then choose between the city views on Chamundi Hill and the lakeside paths at Karanji.","places":["Mysuru Palace","Chamundi Hill","Karanji Lake"]}]},
{"slug":"darjeeling","name":"Darjeeling","region":"West Bengal","country":"India","kind":"town","lat":27.041,"lng":88.2663,"zoom":13,"aliases":"Happy Valley Tea Estate Lloyd Botanical Garden Bhutia Busty Monastery","guide":[{"title":"Ask before walking into tea fields","text":"Check visiting arrangements with the estate, stay on permitted paths and ask before photographing workers or the inside of a monastery.","source":"https://darjeeling.gov.in/tourist-places/","sourceName":"Darjeeling District","reviewedOn":"2026-12-28","intro":"Tea estates spread across the hills below Darjeeling. A walk through the botanical garden and a visit to a hillside monastery offer two ways to explore the town beyond its tea shops.","places":["Happy Valley Tea Estate","Lloyd Botanical Garden","Bhutia Busty Monastery"]}]},
{"slug":"shimla","name":"Shimla","region":"Himachal Pradesh","country":"India","kind":"city","lat":31.1048,"lng":77.1734,"zoom":13,"aliases":"The Ridge Shimla Jakhoo Temple Mall Road Shimla","guide":[{"title":"Allow time for the slopes","text":"Group the Ridge and Mall Road into one walk. Leave extra time for the uphill stretch to Jakhoo and keep food tucked away from monkeys.","source":"https://himachaltourism.gov.in/destination/shimla/","sourceName":"Himachal Tourism","reviewedOn":"2026-12-28","intro":"Shimla follows a mountain ridge lined with pedestrian streets and historic buildings. The climb towards Jakhoo Hill takes you above the town into the trees.","places":["The Ridge Shimla","Jakhoo Temple","Mall Road Shimla"]}]},
{"slug":"udaipur","name":"Udaipur","region":"Rajasthan","country":"India","kind":"city","lat":24.5854,"lng":73.7125,"zoom":13,"aliases":"Lake Pichola City Palace Udaipur Bagore Ki Haveli","guide":[{"title":"Explore the old city on foot","text":"Keep lakeside steps accessible to residents and take your litter with you. Check the departure jetty before booking a lake trip.","source":"https://www.tourism.rajasthan.gov.in/udaipur.html","sourceName":"Rajasthan Tourism","reviewedOn":"2026-12-28","intro":"Lake Pichola frames the palaces and old streets of Udaipur. Walk towards Gangaur Ghat for a closer look at the lakeside architecture of Bagore Ki Haveli.","places":["Lake Pichola","City Palace Udaipur","Bagore Ki Haveli"]}]},
{"slug":"jodhpur","name":"Jodhpur","region":"Rajasthan","country":"India","kind":"city","lat":26.2389,"lng":73.0243,"zoom":13,"aliases":"Mehrangarh Fort Chokhelao Bagh Jaswant Thada","guide":[{"title":"Leave room for residents","text":"Plan the exposed fort approach for a cooler part of the day. The blue lanes are residential, so ask before taking portraits or stepping into courtyards.","source":"https://www.tourism.rajasthan.gov.in/jodhpur.html","sourceName":"Rajasthan Tourism","reviewedOn":"2026-12-28","intro":"Mehrangarh Fort stands on a rocky rise above the blue houses of Jodhpur. Explore the museum collections inside the fort and the garden near its base.","places":["Mehrangarh Fort","Chokhelao Bagh","Jaswant Thada"]}]}
]
$catalog$::jsonb) AS d(slug text,name text,region text,country text,kind text,lat float8,lng float8,zoom int,image text,featured int,aliases text,guide jsonb)
ON CONFLICT(slug) DO NOTHING;

CREATE SEQUENCE traveller_handle_number START 1001;
ALTER TABLE travellers ADD COLUMN handle text NOT NULL DEFAULT ('traveller_' || nextval('traveller_handle_number')::text)
  CONSTRAINT traveller_handle_format CHECK (handle ~ '^[a-z][a-z0-9_]{2,29}$')
  CONSTRAINT traveller_handle_unique UNIQUE;
ALTER SEQUENCE traveller_handle_number OWNED BY travellers.handle;

-- Immutable world catalog. Preserve all existing destination edits.
INSERT INTO destinations(slug,name,region,country,kind,latitude,longitude,zoom,image,featured,aliases,guide)
SELECT slug,name,region,country,kind,lat,lng,zoom,image,featured,coalesce(aliases,''),guide
FROM jsonb_to_recordset($catalog$
[
{"slug":"amaravati","name":"Amaravati","region":"Andhra Pradesh","country":"India","kind":"village","lat":16.57,"lng":80.36,"zoom":12,"aliases":"Amaravati Stupa Archaeological Museum","guide":[{"intro":"An ancient Buddhist centre on the Krishna River, where stone carvings tell the story of the great stupa.","places":["Amaravati Stupa","Archaeological Museum"],"title":"Visiting Amaravati with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Amaravathi,_Palnadu_district","sourceName":"Wikipedia - Amaravati","reviewedOn":"2026-12-28"}]},
{"slug":"visakhapatnam","name":"Visakhapatnam","region":"Andhra Pradesh","country":"India","kind":"city","lat":17.71,"lng":83.3,"zoom":12,"aliases":"Kailasagiri RK Beach","guide":[{"intro":"The Eastern Ghats meet the Bay of Bengal along this port city's beach roads and hill parks.","places":["Kailasagiri","RK Beach"],"title":"Visiting Visakhapatnam with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Visakhapatnam","sourceName":"Wikipedia - Visakhapatnam","reviewedOn":"2026-12-28"}]},
{"slug":"tawang","name":"Tawang","region":"Arunachal Pradesh","country":"India","kind":"town","lat":27.59,"lng":91.86,"zoom":12,"aliases":"Tawang Monastery Sela Pass","guide":[{"intro":"A high Himalayan town threaded with Buddhist monasteries and mountain roads near the Bhutan border.","places":["Tawang Monastery","Sela Pass"],"title":"Visiting Tawang with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Tawang","sourceName":"Wikipedia - Tawang","reviewedOn":"2026-12-28"}]},
{"slug":"guwahati","name":"Guwahati","region":"Assam","country":"India","kind":"city","lat":26.18,"lng":91.74,"zoom":12,"aliases":"Kamakhya Temple Umananda Island","guide":[{"intro":"The Brahmaputra cuts past wooded hills and a small temple island in Assam's largest city.","places":["Kamakhya Temple","Umananda Island"],"title":"Visiting Guwahati with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Guwahati","sourceName":"Wikipedia - Guwahati","reviewedOn":"2026-12-28"}]},
{"slug":"bodh-gaya","name":"Bodh Gaya","region":"Bihar","country":"India","kind":"town","lat":24.696,"lng":84.99,"zoom":12,"aliases":"Mahabodhi Temple Great Buddha Statue","guide":[{"intro":"Pilgrims travel here to the site associated with the enlightenment of the Buddha.","places":["Mahabodhi Temple","Great Buddha Statue"],"title":"Visiting Bodh Gaya with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Bodh_Gaya","sourceName":"Wikipedia - Bodh Gaya","reviewedOn":"2026-12-28"}]},
{"slug":"jagdalpur","name":"Jagdalpur","region":"Chhattisgarh","country":"India","kind":"city","lat":19.07,"lng":82.03,"zoom":12,"aliases":"Chitrakote Falls Tirathgarh Falls","guide":[{"intro":"Bastar's district centre is a starting point for waterfall walks and regional craft markets.","places":["Chitrakote Falls","Tirathgarh Falls"],"title":"Visiting Jagdalpur with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Jagdalpur","sourceName":"Wikipedia - Jagdalpur","reviewedOn":"2026-12-28"}]},
{"slug":"panaji","name":"Panaji","region":"Goa","country":"India","kind":"city","lat":15.49,"lng":73.83,"zoom":12,"aliases":"Fontainhas Miramar Beach","guide":[{"intro":"The Mandovi waterfront leads into narrow streets of Portuguese-era houses in the Goan capital.","places":["Fontainhas","Miramar Beach"],"title":"Visiting Panaji with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Panaji","sourceName":"Wikipedia - Panaji","reviewedOn":"2026-12-28"}]},
{"slug":"ahmedabad","name":"Ahmedabad","region":"Gujarat","country":"India","kind":"city","lat":23.03,"lng":72.58,"zoom":12,"aliases":"Sabarmati Ashram Sidi Saiyyed Mosque","guide":[{"intro":"Carved stone screens and the tightly packed lanes of the old city sit alongside the Sabarmati River.","places":["Sabarmati Ashram","Sidi Saiyyed Mosque"],"title":"Visiting Ahmedabad with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Ahmedabad","sourceName":"Wikipedia - Ahmedabad","reviewedOn":"2026-12-28"}]},
{"slug":"dwarka","name":"Dwarka","region":"Gujarat","country":"India","kind":"city","lat":22.24,"lng":68.97,"zoom":12,"aliases":"Dwarkadhish Temple Gomti Ghat","guide":[{"intro":"A pilgrimage town where the Gomti meets the Arabian Sea on the western edge of Gujarat.","places":["Dwarkadhish Temple","Gomti Ghat"],"title":"Visiting Dwarka with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Dwarka","sourceName":"Wikipedia - Dwarka","reviewedOn":"2026-12-28"}]},
{"slug":"kurukshetra","name":"Kurukshetra","region":"Haryana","country":"India","kind":"city","lat":29.97,"lng":76.84,"zoom":12,"aliases":"Brahma Sarovar Jyotisar","guide":[{"intro":"Sacred tanks and pilgrimage routes connect places associated with the Mahabharata.","places":["Brahma Sarovar","Jyotisar"],"title":"Visiting Kurukshetra with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Kurukshetra","sourceName":"Wikipedia - Kurukshetra","reviewedOn":"2026-12-28"}]},
{"slug":"dharamshala","name":"Dharamshala","region":"Himachal Pradesh","country":"India","kind":"city","lat":32.22,"lng":76.32,"zoom":12,"aliases":"McLeod Ganj Dal Lake Dharamshala","guide":[{"intro":"The Dhauladhar range rises behind hillside neighbourhoods shaped by Tibetan culture.","places":["McLeod Ganj","Dal Lake Dharamshala"],"title":"Visiting Dharamshala with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Dharamshala","sourceName":"Wikipedia - Dharamshala","reviewedOn":"2026-12-28"}]},
{"slug":"ranchi","name":"Ranchi","region":"Jharkhand","country":"India","kind":"city","lat":23.34,"lng":85.31,"zoom":12,"aliases":"Rock Garden Ranchi Hundru Falls","guide":[{"intro":"The capital of Jharkhand sits on a plateau cut by rivers and waterfalls.","places":["Rock Garden Ranchi","Hundru Falls"],"title":"Visiting Ranchi with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Ranchi","sourceName":"Wikipedia - Ranchi","reviewedOn":"2026-12-28"}]},
{"slug":"hampi","name":"Hampi","region":"Karnataka","country":"India","kind":"village","lat":15.335,"lng":76.46,"zoom":12,"aliases":"Virupaksha Temple Vittala Temple","guide":[{"intro":"Granite boulders surround the remains of the Vijayanagara capital beside the Tungabhadra River.","places":["Virupaksha Temple","Vittala Temple"],"title":"Visiting Hampi with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Hampi","sourceName":"Wikipedia - Hampi","reviewedOn":"2026-12-28"}]},
{"slug":"bengaluru","name":"Bengaluru","region":"Karnataka","country":"India","kind":"city","lat":12.972,"lng":77.595,"zoom":12,"aliases":"Cubbon Park Lalbagh Bangalore","guide":[{"intro":"Large gardens and shaded avenues give the Karnataka capital pockets of quiet between busy commercial districts.","places":["Cubbon Park","Lalbagh"],"title":"Visiting Bengaluru with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Bangalore","sourceName":"Wikipedia - Bengaluru","reviewedOn":"2026-12-28"}]},
{"slug":"kochi","name":"Kochi","region":"Kerala","country":"India","kind":"city","lat":9.97,"lng":76.28,"zoom":12,"aliases":"Fort Kochi Mattancherry Palace","guide":[{"intro":"Ferries cross this natural harbour between islands, old trading districts and the modern city.","places":["Fort Kochi","Mattancherry Palace"],"title":"Visiting Kochi with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Kochi","sourceName":"Wikipedia - Kochi","reviewedOn":"2026-12-28"}]},
{"slug":"munnar","name":"Munnar","region":"Kerala","country":"India","kind":"town","lat":10.09,"lng":77.06,"zoom":12,"aliases":"Tea Museum Eravikulam National Park","guide":[{"intro":"Tea plantations cover the rolling Western Ghats around this hill town.","places":["Tea Museum","Eravikulam National Park"],"title":"Visiting Munnar with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Munnar","sourceName":"Wikipedia - Munnar","reviewedOn":"2026-12-28"}]},
{"slug":"khajuraho","name":"Khajuraho","region":"Madhya Pradesh","country":"India","kind":"town","lat":24.85,"lng":79.93,"zoom":12,"aliases":"Kandariya Mahadeva Temple Lakshmana Temple","guide":[{"intro":"The Chandela temples are known for intricate sculpture and soaring stone towers.","places":["Kandariya Mahadeva Temple","Lakshmana Temple"],"title":"Visiting Khajuraho with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Khajuraho","sourceName":"Wikipedia - Khajuraho","reviewedOn":"2026-12-28"}]},
{"slug":"bhopal","name":"Bhopal","region":"Madhya Pradesh","country":"India","kind":"city","lat":23.26,"lng":77.41,"zoom":12,"aliases":"Upper Lake Taj-ul-Masajid","guide":[{"intro":"Two urban lakes sit at the heart of a city known for mosques and museums.","places":["Upper Lake","Taj-ul-Masajid"],"title":"Visiting Bhopal with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Bhopal","sourceName":"Wikipedia - Bhopal","reviewedOn":"2026-12-28"}]},
{"slug":"mumbai","name":"Mumbai","region":"Maharashtra","country":"India","kind":"city","lat":18.94,"lng":72.84,"zoom":12,"aliases":"Gateway of India Marine Drive","guide":[{"intro":"Look for Art Deco facades along the waterfront and historic buildings around the old harbour.","places":["Gateway of India","Marine Drive"],"title":"Visiting Mumbai with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Mumbai","sourceName":"Wikipedia - Mumbai","reviewedOn":"2026-12-28"}]},
{"slug":"pune","name":"Pune","region":"Maharashtra","country":"India","kind":"city","lat":18.52,"lng":73.86,"zoom":12,"aliases":"Shaniwar Wada Aga Khan Palace","guide":[{"intro":"The former Peshwa capital combines Maratha history with neighbourhood markets and museums.","places":["Shaniwar Wada","Aga Khan Palace"],"title":"Visiting Pune with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Pune","sourceName":"Wikipedia - Pune","reviewedOn":"2026-12-28"}]},
{"slug":"imphal","name":"Imphal","region":"Manipur","country":"India","kind":"city","lat":24.81,"lng":93.94,"zoom":12,"aliases":"Kangla Fort Ima Keithel","guide":[{"intro":"The valley capital is home to a historic royal enclosure and a market run by women.","places":["Kangla Fort","Ima Keithel"],"title":"Visiting Imphal with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Imphal","sourceName":"Wikipedia - Imphal","reviewedOn":"2026-12-28"}]},
{"slug":"shillong","name":"Shillong","region":"Meghalaya","country":"India","kind":"city","lat":25.58,"lng":91.89,"zoom":12,"aliases":"Ward's Lake Elephant Falls","guide":[{"intro":"Pine-covered hills, lakes and waterfalls shape the capital of Meghalaya.","places":["Ward's Lake","Elephant Falls"],"title":"Visiting Shillong with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Shillong","sourceName":"Wikipedia - Shillong","reviewedOn":"2026-12-28"}]},
{"slug":"cherrapunji","name":"Cherrapunji","region":"Meghalaya","country":"India","kind":"town","lat":25.27,"lng":91.73,"zoom":12,"aliases":"Nohkalikai Falls Mawsmai Cave","guide":[{"intro":"Also known as Sohra, this Khasi Hills town looks out over deep valleys and seasonal waterfalls.","places":["Nohkalikai Falls","Mawsmai Cave"],"title":"Visiting Cherrapunji with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Cherrapunji","sourceName":"Wikipedia - Cherrapunji","reviewedOn":"2026-12-28"}]},
{"slug":"aizawl","name":"Aizawl","region":"Mizoram","country":"India","kind":"city","lat":23.73,"lng":92.72,"zoom":12,"aliases":"Mizoram State Museum Durtlang Hills","guide":[{"intro":"Neighbourhoods climb steep ridges in the hill capital of Mizoram.","places":["Mizoram State Museum","Durtlang Hills"],"title":"Visiting Aizawl with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Aizawl","sourceName":"Wikipedia - Aizawl","reviewedOn":"2026-12-28"}]},
{"slug":"kohima","name":"Kohima","region":"Nagaland","country":"India","kind":"city","lat":25.67,"lng":94.11,"zoom":12,"aliases":"Kohima War Cemetery Kisama Heritage Village","guide":[{"intro":"A hill city with a Second World War memorial and nearby villages celebrating Naga traditions.","places":["Kohima War Cemetery","Kisama Heritage Village"],"title":"Visiting Kohima with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Kohima","sourceName":"Wikipedia - Kohima","reviewedOn":"2026-12-28"}]},
{"slug":"puri","name":"Puri","region":"Odisha","country":"India","kind":"city","lat":19.8,"lng":85.83,"zoom":12,"aliases":"Jagannath Temple Puri Beach","guide":[{"intro":"The Bay of Bengal beach and the pilgrimage route to Jagannath Temple draw very different crowds.","places":["Jagannath Temple","Puri Beach"],"title":"Visiting Puri with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Puri","sourceName":"Wikipedia - Puri","reviewedOn":"2026-12-28"}]},
{"slug":"bhubaneswar","name":"Bhubaneswar","region":"Odisha","country":"India","kind":"city","lat":20.27,"lng":85.84,"zoom":12,"aliases":"Lingaraja Temple Udayagiri and Khandagiri Caves","guide":[{"intro":"Historic temple architecture and rock-cut caves surround Odisha's modern capital.","places":["Lingaraja Temple","Udayagiri and Khandagiri Caves"],"title":"Visiting Bhubaneswar with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Bhubaneswar","sourceName":"Wikipedia - Bhubaneswar","reviewedOn":"2026-12-28"}]},
{"slug":"amritsar","name":"Amritsar","region":"Punjab","country":"India","kind":"city","lat":31.63,"lng":74.87,"zoom":12,"aliases":"Golden Temple Jallianwala Bagh","guide":[{"intro":"The sacred pool at the heart of the Golden Temple complex anchors the old city's lanes.","places":["Golden Temple","Jallianwala Bagh"],"title":"Visiting Amritsar with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Amritsar","sourceName":"Wikipedia - Amritsar","reviewedOn":"2026-12-28"}]},
{"slug":"jaisalmer","name":"Jaisalmer","region":"Rajasthan","country":"India","kind":"city","lat":26.92,"lng":70.91,"zoom":12,"aliases":"Jaisalmer Fort Gadisar Lake","guide":[{"intro":"Golden sandstone homes, carved balconies and a living fort rise above the Thar Desert.","places":["Jaisalmer Fort","Gadisar Lake"],"title":"Visiting Jaisalmer with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Jaisalmer","sourceName":"Wikipedia - Jaisalmer","reviewedOn":"2026-12-28"}]},
{"slug":"pushkar","name":"Pushkar","region":"Rajasthan","country":"India","kind":"town","lat":26.49,"lng":74.55,"zoom":12,"aliases":"Pushkar Lake Brahma Temple","guide":[{"intro":"Pilgrims descend to the lake by rows of steps surrounded by temples and bazaars.","places":["Pushkar Lake","Brahma Temple"],"title":"Visiting Pushkar with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Pushkar","sourceName":"Wikipedia - Pushkar","reviewedOn":"2026-12-28"}]},
{"slug":"gangtok","name":"Gangtok","region":"Sikkim","country":"India","kind":"city","lat":27.33,"lng":88.61,"zoom":12,"aliases":"MG Marg Rumtek Monastery","guide":[{"intro":"A hillside capital with pedestrian shopping streets and monasteries in the surrounding valleys.","places":["MG Marg","Rumtek Monastery"],"title":"Visiting Gangtok with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Gangtok","sourceName":"Wikipedia - Gangtok","reviewedOn":"2026-12-28"}]},
{"slug":"chennai","name":"Chennai","region":"Tamil Nadu","country":"India","kind":"city","lat":13.08,"lng":80.27,"zoom":12,"aliases":"Marina Beach Kapaleeshwarar Temple","guide":[{"intro":"The Coromandel Coast frames a city of long beaches, classical music and temple neighbourhoods.","places":["Marina Beach","Kapaleeshwarar Temple"],"title":"Visiting Chennai with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Chennai","sourceName":"Wikipedia - Chennai","reviewedOn":"2026-12-28"}]},
{"slug":"madurai","name":"Madurai","region":"Tamil Nadu","country":"India","kind":"city","lat":9.92,"lng":78.12,"zoom":12,"aliases":"Meenakshi Temple Thirumalai Nayakkar Mahal","guide":[{"intro":"Market streets radiate from the colourful gateway towers of the Meenakshi temple complex.","places":["Meenakshi Temple","Thirumalai Nayakkar Mahal"],"title":"Visiting Madurai with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Madurai","sourceName":"Wikipedia - Madurai","reviewedOn":"2026-12-28"}]},
{"slug":"ooty","name":"Ooty","region":"Tamil Nadu","country":"India","kind":"town","lat":11.41,"lng":76.7,"zoom":12,"aliases":"Government Botanical Garden Ooty Lake","guide":[{"intro":"Also called Udhagamandalam, this Nilgiri hill station is known for gardens and a mountain railway.","places":["Government Botanical Garden","Ooty Lake"],"title":"Visiting Ooty with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Ooty","sourceName":"Wikipedia - Ooty","reviewedOn":"2026-12-28"}]},
{"slug":"hyderabad","name":"Hyderabad","region":"Telangana","country":"India","kind":"city","lat":17.39,"lng":78.49,"zoom":12,"aliases":"Charminar Golconda Fort","guide":[{"intro":"The Musi River divides a city known for its bazaars, granite forts and Deccan cuisine.","places":["Charminar","Golconda Fort"],"title":"Visiting Hyderabad with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Hyderabad","sourceName":"Wikipedia - Hyderabad","reviewedOn":"2026-12-28"}]},
{"slug":"agartala","name":"Agartala","region":"Tripura","country":"India","kind":"city","lat":23.83,"lng":91.28,"zoom":12,"aliases":"Ujjayanta Palace Neermahal","guide":[{"intro":"Palace gardens and lakes trace the history of Tripura's former royal capital.","places":["Ujjayanta Palace","Neermahal"],"title":"Visiting Agartala with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Agartala","sourceName":"Wikipedia - Agartala","reviewedOn":"2026-12-28"}]},
{"slug":"ayodhya","name":"Ayodhya","region":"Uttar Pradesh","country":"India","kind":"city","lat":26.8,"lng":82.2,"zoom":12,"aliases":"Ram Mandir Hanuman Garhi","guide":[{"intro":"The Sarayu riverfront and pilgrimage routes are central to this historic city.","places":["Ram Mandir","Hanuman Garhi"],"title":"Visiting Ayodhya with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Ayodhya","sourceName":"Wikipedia - Ayodhya","reviewedOn":"2026-12-28"}]},
{"slug":"nainital","name":"Nainital","region":"Uttarakhand","country":"India","kind":"town","lat":29.38,"lng":79.46,"zoom":12,"aliases":"Naini Lake Snow View Point","guide":[{"intro":"Forested slopes form a natural bowl around the town's central lake.","places":["Naini Lake","Snow View Point"],"title":"Visiting Nainital with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Nainital","sourceName":"Wikipedia - Nainital","reviewedOn":"2026-12-28"}]},
{"slug":"mussoorie","name":"Mussoorie","region":"Uttarakhand","country":"India","kind":"town","lat":30.46,"lng":78.07,"zoom":12,"aliases":"Gun Hill Kempty Falls","guide":[{"intro":"The hill station stretches along a ridge overlooking the Doon Valley.","places":["Gun Hill","Kempty Falls"],"title":"Visiting Mussoorie with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Mussoorie","sourceName":"Wikipedia - Mussoorie","reviewedOn":"2026-12-28"}]},
{"slug":"kolkata","name":"Kolkata","region":"West Bengal","country":"India","kind":"city","lat":22.57,"lng":88.36,"zoom":12,"aliases":"Victoria Memorial Howrah Bridge","guide":[{"intro":"Trams, book markets and riverside ghats are part of the landscape of this former colonial capital.","places":["Victoria Memorial","Howrah Bridge"],"title":"Visiting Kolkata with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Kolkata","sourceName":"Wikipedia - Kolkata","reviewedOn":"2026-12-28"}]},
{"slug":"new-delhi","name":"New Delhi","region":"Delhi","country":"India","kind":"city","lat":28.61,"lng":77.21,"zoom":12,"aliases":"India Gate Humayun's Tomb","guide":[{"intro":"Broad avenues, public gardens and Mughal monuments share space in India's capital.","places":["India Gate","Humayun's Tomb"],"title":"Visiting New Delhi with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/New_Delhi","sourceName":"Wikipedia - New Delhi","reviewedOn":"2026-12-28"}]},
{"slug":"srinagar","name":"Srinagar","region":"Jammu and Kashmir","country":"India","kind":"city","lat":34.08,"lng":74.8,"zoom":12,"aliases":"Dal Lake Shalimar Bagh","guide":[{"intro":"Houseboats and floating gardens occupy the lake waters below the Zabarwan range.","places":["Dal Lake","Shalimar Bagh"],"title":"Visiting Srinagar with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Srinagar","sourceName":"Wikipedia - Srinagar","reviewedOn":"2026-12-28"}]},
{"slug":"gulmarg","name":"Gulmarg","region":"Jammu and Kashmir","country":"India","kind":"town","lat":34.05,"lng":74.38,"zoom":12,"aliases":"Gulmarg Gondola Apharwat Peak","guide":[{"intro":"Meadows and mountain slopes make this a base for seasonal outdoor trips in Kashmir.","places":["Gulmarg Gondola","Apharwat Peak"],"title":"Visiting Gulmarg with care","text":"Check local access before setting out. Stay on marked paths and carry your waste back with you.","source":"https://en.wikipedia.org/wiki/Gulmarg","sourceName":"Wikipedia - Gulmarg","reviewedOn":"2026-12-28"}]},
{"slug":"leh","name":"Leh","region":"Ladakh","country":"India","kind":"town","lat":34.16,"lng":77.58,"zoom":12,"aliases":"Leh Palace Shanti Stupa","guide":[{"intro":"A former trading town in the Indus valley, overlooked by a hilltop royal palace.","places":["Leh Palace","Shanti Stupa"],"title":"Visiting Leh with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Leh","sourceName":"Wikipedia - Leh","reviewedOn":"2026-12-28"}]},
{"slug":"puducherry","name":"Puducherry","region":"Puducherry","country":"India","kind":"city","lat":11.93,"lng":79.83,"zoom":12,"aliases":"Promenade Beach Sri Aurobindo Ashram Pondicherry","guide":[{"intro":"The seafront promenade meets a grid of streets with French and Tamil architectural influences.","places":["Promenade Beach","Sri Aurobindo Ashram"],"title":"Visiting Puducherry with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Pondicherry","sourceName":"Wikipedia - Puducherry","reviewedOn":"2026-12-28"}]},
{"slug":"chandigarh","name":"Chandigarh","region":"Chandigarh","country":"India","kind":"city","lat":30.74,"lng":76.78,"zoom":12,"aliases":"Rock Garden Sukhna Lake","guide":[{"intro":"A planned city at the foot of the Shivaliks, with landscaped public spaces and modernist buildings.","places":["Rock Garden","Sukhna Lake"],"title":"Visiting Chandigarh with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Chandigarh","sourceName":"Wikipedia - Chandigarh","reviewedOn":"2026-12-28"}]},
{"slug":"port-blair","name":"Port Blair","region":"Andaman and Nicobar Islands","country":"India","kind":"city","lat":11.62,"lng":92.73,"zoom":12,"aliases":"Cellular Jail Corbyn's Cove Beach Sri Vijaya Puram","guide":[{"intro":"The island capital, also called Sri Vijaya Puram, combines harbour views with Indian independence history.","places":["Cellular Jail","Corbyn's Cove Beach"],"title":"Visiting Port Blair with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Port_Blair","sourceName":"Wikipedia - Port Blair","reviewedOn":"2026-12-28"}]},
{"slug":"diu","name":"Diu","region":"Dadra and Nagar Haveli and Daman and Diu","country":"India","kind":"town","lat":20.71,"lng":70.99,"zoom":12,"aliases":"Diu Fort Nagoa Beach","guide":[{"intro":"A coastal town on an island off Gujarat, with Portuguese fortifications and sandy bays.","places":["Diu Fort","Nagoa Beach"],"title":"Visiting Diu with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Diu,_India","sourceName":"Wikipedia - Diu","reviewedOn":"2026-12-28"}]},
{"slug":"kavaratti","name":"Kavaratti","region":"Lakshadweep","country":"India","kind":"town","lat":10.56,"lng":72.64,"zoom":12,"aliases":"Kavaratti Lagoon Marine Aquarium","guide":[{"intro":"The island capital of Lakshadweep faces a shallow lagoon fringed by coral reefs.","places":["Kavaratti Lagoon","Marine Aquarium"],"title":"Visiting Kavaratti with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Kavaratti","sourceName":"Wikipedia - Kavaratti","reviewedOn":"2026-12-28"}]},
{"slug":"tokyo","name":"Tokyo","region":"Tokyo","country":"Japan","kind":"city","lat":35.68,"lng":139.69,"zoom":12,"aliases":"Senso-ji Meiji Shrine","guide":[{"intro":"Tokyo's rail lines connect historic Asakusa with the forested shrine grounds of Harajuku.","places":["Senso-ji","Meiji Shrine"],"title":"Visiting Tokyo with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Tokyo","sourceName":"Wikipedia - Tokyo","reviewedOn":"2026-12-28"}]},
{"slug":"kyoto","name":"Kyoto","region":"Kyoto","country":"Japan","kind":"city","lat":35.01,"lng":135.77,"zoom":12,"aliases":"Kiyomizu-dera Fushimi Inari Shrine","guide":[{"intro":"The former imperial capital is known for wooden streets, hillside temples and carefully designed gardens.","places":["Kiyomizu-dera","Fushimi Inari Shrine"],"title":"Visiting Kyoto with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Kyoto","sourceName":"Wikipedia - Kyoto","reviewedOn":"2026-12-28"}]},
{"slug":"osaka","name":"Osaka","region":"Osaka","country":"Japan","kind":"city","lat":34.69,"lng":135.5,"zoom":12,"aliases":"Osaka Castle Dotonbori","guide":[{"intro":"Canals and illuminated food streets surround the heart of this Kansai port city.","places":["Osaka Castle","Dotonbori"],"title":"Visiting Osaka with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Osaka","sourceName":"Wikipedia - Osaka","reviewedOn":"2026-12-28"}]},
{"slug":"nara","name":"Nara","region":"Nara","country":"Japan","kind":"city","lat":34.68,"lng":135.8,"zoom":12,"aliases":"Nara Park Todai-ji","guide":[{"intro":"Deer wander the park around some of Japan's oldest Buddhist monuments.","places":["Nara Park","Todai-ji"],"title":"Visiting Nara with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Nara_(city)","sourceName":"Wikipedia - Nara","reviewedOn":"2026-12-28"}]},
{"slug":"hiroshima","name":"Hiroshima","region":"Hiroshima","country":"Japan","kind":"city","lat":34.39,"lng":132.46,"zoom":12,"aliases":"Peace Memorial Park Shukkei-en","guide":[{"intro":"Rivers flow through the city between places of remembrance and restored gardens.","places":["Peace Memorial Park","Shukkei-en"],"title":"Visiting Hiroshima with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Hiroshima","sourceName":"Wikipedia - Hiroshima","reviewedOn":"2026-12-28"}]},
{"slug":"sapporo","name":"Sapporo","region":"Hokkaido","country":"Japan","kind":"city","lat":43.06,"lng":141.35,"zoom":12,"aliases":"Odori Park Sapporo Clock Tower","guide":[{"intro":"Hokkaido's largest city is laid out around a long central park.","places":["Odori Park","Sapporo Clock Tower"],"title":"Visiting Sapporo with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Sapporo","sourceName":"Wikipedia - Sapporo","reviewedOn":"2026-12-28"}]},
{"slug":"hakone","name":"Hakone","region":"Kanagawa","country":"Japan","kind":"town","lat":35.23,"lng":139.11,"zoom":12,"aliases":"Lake Ashi Hakone Open-Air Museum","guide":[{"intro":"Hot springs, lakes and volcanic landscapes fill the mountains west of Tokyo.","places":["Lake Ashi","Hakone Open-Air Museum"],"title":"Visiting Hakone with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Hakone","sourceName":"Wikipedia - Hakone","reviewedOn":"2026-12-28"}]},
{"slug":"kanazawa","name":"Kanazawa","region":"Ishikawa","country":"Japan","kind":"city","lat":36.56,"lng":136.66,"zoom":12,"aliases":"Kenroku-en Kanazawa Castle","guide":[{"intro":"Samurai districts and traditional gardens recall the city's castle-town past.","places":["Kenroku-en","Kanazawa Castle"],"title":"Visiting Kanazawa with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Kanazawa","sourceName":"Wikipedia - Kanazawa","reviewedOn":"2026-12-28"}]},
{"slug":"nikko","name":"Nikko","region":"Tochigi","country":"Japan","kind":"city","lat":36.75,"lng":139.6,"zoom":12,"aliases":"Toshogu Shrine Kegon Falls","guide":[{"intro":"Ornate shrines and forested waterfalls sit in the mountains north of Tokyo.","places":["Toshogu Shrine","Kegon Falls"],"title":"Visiting Nikko with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Nikko,_Tochigi","sourceName":"Wikipedia - Nikko","reviewedOn":"2026-12-28"}]},
{"slug":"fukuoka","name":"Fukuoka","region":"Fukuoka","country":"Japan","kind":"city","lat":33.59,"lng":130.4,"zoom":12,"aliases":"Ohori Park Kushida Shrine","guide":[{"intro":"Kyushu's coastal hub is known for waterfront parks and small evening food stalls.","places":["Ohori Park","Kushida Shrine"],"title":"Visiting Fukuoka with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Fukuoka","sourceName":"Wikipedia - Fukuoka","reviewedOn":"2026-12-28"}]},
{"slug":"paris","name":"Paris","region":"Ile-de-France","country":"France","kind":"city","lat":48.86,"lng":2.35,"zoom":12,"aliases":"Eiffel Tower Louvre Museum","guide":[{"intro":"The Seine links landmark museums, historic bridges and neighbourhood markets.","places":["Eiffel Tower","Louvre Museum"],"title":"Visiting Paris with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Paris","sourceName":"Wikipedia - Paris","reviewedOn":"2026-12-28"}]},
{"slug":"nice","name":"Nice","region":"Provence-Alpes-Cote d'Azur","country":"France","kind":"city","lat":43.71,"lng":7.26,"zoom":12,"aliases":"Promenade des Anglais Castle Hill","guide":[{"intro":"The old town opens onto a long seafront promenade on the French Riviera.","places":["Promenade des Anglais","Castle Hill"],"title":"Visiting Nice with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Nice","sourceName":"Wikipedia - Nice","reviewedOn":"2026-12-28"}]},
{"slug":"lyon","name":"Lyon","region":"Auvergne-Rhone-Alpes","country":"France","kind":"city","lat":45.76,"lng":4.84,"zoom":12,"aliases":"Vieux Lyon Fourviere Basilica","guide":[{"intro":"Two rivers meet below hillside churches and Renaissance passageways.","places":["Vieux Lyon","Fourviere Basilica"],"title":"Visiting Lyon with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Lyon","sourceName":"Wikipedia - Lyon","reviewedOn":"2026-12-28"}]},
{"slug":"marseille","name":"Marseille","region":"Provence-Alpes-Cote d'Azur","country":"France","kind":"city","lat":43.3,"lng":5.37,"zoom":12,"aliases":"Old Port Notre-Dame de la Garde","guide":[{"intro":"A working Mediterranean port with a lively harbour and hilltop basilica.","places":["Old Port","Notre-Dame de la Garde"],"title":"Visiting Marseille with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Marseille","sourceName":"Wikipedia - Marseille","reviewedOn":"2026-12-28"}]},
{"slug":"bordeaux","name":"Bordeaux","region":"Nouvelle-Aquitaine","country":"France","kind":"city","lat":44.84,"lng":-0.58,"zoom":12,"aliases":"Place de la Bourse La Cite du Vin","guide":[{"intro":"Elegant quays trace a bend in the Garonne through a historic wine trading centre.","places":["Place de la Bourse","La Cite du Vin"],"title":"Visiting Bordeaux with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Bordeaux","sourceName":"Wikipedia - Bordeaux","reviewedOn":"2026-12-28"}]},
{"slug":"strasbourg","name":"Strasbourg","region":"Grand Est","country":"France","kind":"city","lat":48.58,"lng":7.75,"zoom":12,"aliases":"Strasbourg Cathedral Petite France","guide":[{"intro":"Half-timbered houses line canals near the cathedral in the Alsatian capital.","places":["Strasbourg Cathedral","Petite France"],"title":"Visiting Strasbourg with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Strasbourg","sourceName":"Wikipedia - Strasbourg","reviewedOn":"2026-12-28"}]},
{"slug":"versailles","name":"Versailles","region":"Ile-de-France","country":"France","kind":"city","lat":48.8,"lng":2.13,"zoom":12,"aliases":"Palace of Versailles Grand Trianon","guide":[{"intro":"The royal court shaped the city's avenues, formal gardens and palace grounds.","places":["Palace of Versailles","Grand Trianon"],"title":"Visiting Versailles with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Versailles,_Yvelines","sourceName":"Wikipedia - Versailles","reviewedOn":"2026-12-28"}]},
{"slug":"annecy","name":"Annecy","region":"Auvergne-Rhone-Alpes","country":"France","kind":"city","lat":45.9,"lng":6.13,"zoom":12,"aliases":"Lake Annecy Palais de l'Isle","guide":[{"intro":"Canals wind through the old town before opening onto an Alpine lake.","places":["Lake Annecy","Palais de l'Isle"],"title":"Visiting Annecy with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Annecy","sourceName":"Wikipedia - Annecy","reviewedOn":"2026-12-28"}]},
{"slug":"avignon","name":"Avignon","region":"Provence-Alpes-Cote d'Azur","country":"France","kind":"city","lat":43.95,"lng":4.81,"zoom":12,"aliases":"Palais des Papes Pont Saint-Benezet","guide":[{"intro":"Stone ramparts enclose a former seat of the papacy along the Rhone.","places":["Palais des Papes","Pont Saint-Benezet"],"title":"Visiting Avignon with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Avignon","sourceName":"Wikipedia - Avignon","reviewedOn":"2026-12-28"}]},
{"slug":"chamonix","name":"Chamonix","region":"Auvergne-Rhone-Alpes","country":"France","kind":"town","lat":45.92,"lng":6.87,"zoom":12,"aliases":"Aiguille du Midi Mer de Glace","guide":[{"intro":"The Mont Blanc valley is a centre for mountain railways and glacier viewpoints.","places":["Aiguille du Midi","Mer de Glace"],"title":"Visiting Chamonix with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Chamonix","sourceName":"Wikipedia - Chamonix","reviewedOn":"2026-12-28"}]},
{"slug":"rome","name":"Rome","region":"Lazio","country":"Italy","kind":"city","lat":41.9,"lng":12.49,"zoom":12,"aliases":"Colosseum Trevi Fountain","guide":[{"intro":"Ancient forums, fountains and neighbourhood piazzas fill the streets along the Tiber.","places":["Colosseum","Trevi Fountain"],"title":"Visiting Rome with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Rome","sourceName":"Wikipedia - Rome","reviewedOn":"2026-12-28"}]},
{"slug":"florence","name":"Florence","region":"Tuscany","country":"Italy","kind":"city","lat":43.77,"lng":11.25,"zoom":12,"aliases":"Uffizi Gallery Ponte Vecchio","guide":[{"intro":"The Arno divides a compact Renaissance centre from artisan workshops across the river.","places":["Uffizi Gallery","Ponte Vecchio"],"title":"Visiting Florence with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Florence","sourceName":"Wikipedia - Florence","reviewedOn":"2026-12-28"}]},
{"slug":"venice","name":"Venice","region":"Veneto","country":"Italy","kind":"city","lat":45.44,"lng":12.32,"zoom":12,"aliases":"Rialto Bridge St Mark's Square","guide":[{"intro":"Footbridges and water buses connect islands along the Venetian lagoon.","places":["Rialto Bridge","St Mark's Square"],"title":"Visiting Venice with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Venice","sourceName":"Wikipedia - Venice","reviewedOn":"2026-12-28"}]},
{"slug":"milan","name":"Milan","region":"Lombardy","country":"Italy","kind":"city","lat":45.46,"lng":9.19,"zoom":12,"aliases":"Milan Cathedral Sforza Castle","guide":[{"intro":"Gothic architecture meets contemporary design in Lombardy's capital.","places":["Milan Cathedral","Sforza Castle"],"title":"Visiting Milan with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Milan","sourceName":"Wikipedia - Milan","reviewedOn":"2026-12-28"}]},
{"slug":"naples","name":"Naples","region":"Campania","country":"Italy","kind":"city","lat":40.85,"lng":14.27,"zoom":12,"aliases":"Castel Nuovo Naples National Archaeological Museum","guide":[{"intro":"The historic centre climbs away from the bay beneath Mount Vesuvius.","places":["Castel Nuovo","Naples National Archaeological Museum"],"title":"Visiting Naples with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Naples","sourceName":"Wikipedia - Naples","reviewedOn":"2026-12-28"}]},
{"slug":"pisa","name":"Pisa","region":"Tuscany","country":"Italy","kind":"city","lat":43.72,"lng":10.4,"zoom":12,"aliases":"Leaning Tower of Pisa Pisa Cathedral","guide":[{"intro":"The marble buildings of the cathedral square stand beyond the streets of this university town.","places":["Leaning Tower of Pisa","Pisa Cathedral"],"title":"Visiting Pisa with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Pisa","sourceName":"Wikipedia - Pisa","reviewedOn":"2026-12-28"}]},
{"slug":"bologna","name":"Bologna","region":"Emilia-Romagna","country":"Italy","kind":"city","lat":44.49,"lng":11.34,"zoom":12,"aliases":"Piazza Maggiore Two Towers","guide":[{"intro":"Long arcades link medieval towers, food markets and university buildings.","places":["Piazza Maggiore","Two Towers"],"title":"Visiting Bologna with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Bologna","sourceName":"Wikipedia - Bologna","reviewedOn":"2026-12-28"}]},
{"slug":"verona","name":"Verona","region":"Veneto","country":"Italy","kind":"city","lat":45.44,"lng":10.99,"zoom":12,"aliases":"Verona Arena Piazza delle Erbe","guide":[{"intro":"A Roman amphitheatre anchors the centre of this city on the Adige.","places":["Verona Arena","Piazza delle Erbe"],"title":"Visiting Verona with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Verona","sourceName":"Wikipedia - Verona","reviewedOn":"2026-12-28"}]},
{"slug":"palermo","name":"Palermo","region":"Sicily","country":"Italy","kind":"city","lat":38.12,"lng":13.36,"zoom":12,"aliases":"Palermo Cathedral Palazzo dei Normanni","guide":[{"intro":"Arab, Norman and Baroque influences meet in the Sicilian capital.","places":["Palermo Cathedral","Palazzo dei Normanni"],"title":"Visiting Palermo with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Palermo","sourceName":"Wikipedia - Palermo","reviewedOn":"2026-12-28"}]},
{"slug":"amalfi","name":"Amalfi","region":"Campania","country":"Italy","kind":"town","lat":40.63,"lng":14.6,"zoom":12,"aliases":"Amalfi Cathedral Museum of Paper","guide":[{"intro":"A historic maritime town where steep lanes climb from the Mediterranean shore.","places":["Amalfi Cathedral","Museum of Paper"],"title":"Visiting Amalfi with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Amalfi","sourceName":"Wikipedia - Amalfi","reviewedOn":"2026-12-28"}]},
{"slug":"bangkok","name":"Bangkok","region":"Bangkok","country":"Thailand","kind":"city","lat":13.76,"lng":100.5,"zoom":12,"aliases":"Grand Palace Wat Arun","guide":[{"intro":"The Chao Phraya River is a natural route between royal buildings and temple complexes.","places":["Grand Palace","Wat Arun"],"title":"Visiting Bangkok with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Bangkok","sourceName":"Wikipedia - Bangkok","reviewedOn":"2026-12-28"}]},
{"slug":"chiang-mai","name":"Chiang Mai","region":"Chiang Mai","country":"Thailand","kind":"city","lat":18.79,"lng":98.98,"zoom":12,"aliases":"Wat Chedi Luang Doi Suthep","guide":[{"intro":"A moat surrounds the old city below the forested hills of northern Thailand.","places":["Wat Chedi Luang","Doi Suthep"],"title":"Visiting Chiang Mai with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Chiang_Mai","sourceName":"Wikipedia - Chiang Mai","reviewedOn":"2026-12-28"}]},
{"slug":"phuket","name":"Phuket","region":"Phuket","country":"Thailand","kind":"city","lat":7.88,"lng":98.39,"zoom":12,"aliases":"Old Phuket Town Wat Chalong","guide":[{"intro":"Painted shophouses and cafes line the old streets of this island's capital.","places":["Old Phuket Town","Wat Chalong"],"title":"Visiting Phuket with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Phuket_City","sourceName":"Wikipedia - Phuket","reviewedOn":"2026-12-28"}]},
{"slug":"krabi","name":"Krabi","region":"Krabi","country":"Thailand","kind":"city","lat":8.06,"lng":98.91,"zoom":12,"aliases":"Tiger Cave Temple Railay Beach","guide":[{"intro":"The river town is a starting point for limestone caves and nearby Andaman beaches.","places":["Tiger Cave Temple","Railay Beach"],"title":"Visiting Krabi with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Krabi_(town)","sourceName":"Wikipedia - Krabi","reviewedOn":"2026-12-28"}]},
{"slug":"pattaya","name":"Pattaya","region":"Chonburi","country":"Thailand","kind":"city","lat":12.92,"lng":100.88,"zoom":12,"aliases":"Sanctuary of Truth Pattaya Beach","guide":[{"intro":"This Gulf of Thailand resort stretches along a bay south of Bangkok.","places":["Sanctuary of Truth","Pattaya Beach"],"title":"Visiting Pattaya with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Pattaya","sourceName":"Wikipedia - Pattaya","reviewedOn":"2026-12-28"}]},
{"slug":"ayutthaya","name":"Ayutthaya","region":"Phra Nakhon Si Ayutthaya","country":"Thailand","kind":"city","lat":14.35,"lng":100.57,"zoom":12,"aliases":"Wat Mahathat Wat Chaiwatthanaram","guide":[{"intro":"Temple ruins and brick towers mark the former Siamese capital on a river island.","places":["Wat Mahathat","Wat Chaiwatthanaram"],"title":"Visiting Ayutthaya with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Phra_Nakhon_Si_Ayutthaya_(city)","sourceName":"Wikipedia - Ayutthaya","reviewedOn":"2026-12-28"}]},
{"slug":"chiang-rai","name":"Chiang Rai","region":"Chiang Rai","country":"Thailand","kind":"city","lat":19.91,"lng":99.83,"zoom":12,"aliases":"White Temple Blue Temple","guide":[{"intro":"Contemporary temple art brings colour to this northern city near the Kok River.","places":["White Temple","Blue Temple"],"title":"Visiting Chiang Rai with care","text":"Check visitor rules before entering places of worship. Follow local footwear and photography guidance and leave space for worshippers.","source":"https://en.wikipedia.org/wiki/Chiang_Rai","sourceName":"Wikipedia - Chiang Rai","reviewedOn":"2026-12-28"}]},
{"slug":"hua-hin","name":"Hua Hin","region":"Prachuap Khiri Khan","country":"Thailand","kind":"town","lat":12.57,"lng":99.96,"zoom":12,"aliases":"Hua Hin Beach Cicada Market","guide":[{"intro":"A seaside resort with a long beach, traditional markets and a royal history.","places":["Hua Hin Beach","Cicada Market"],"title":"Visiting Hua Hin with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Hua_Hin_district","sourceName":"Wikipedia - Hua Hin","reviewedOn":"2026-12-28"}]},
{"slug":"sukhothai","name":"Sukhothai","region":"Sukhothai","country":"Thailand","kind":"city","lat":17.01,"lng":99.82,"zoom":12,"aliases":"Sukhothai Historical Park Wat Si Chum","guide":[{"intro":"The modern town sits near the lakes and ruined temples of an early Thai capital.","places":["Sukhothai Historical Park","Wat Si Chum"],"title":"Visiting Sukhothai with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Sukhothai_Thani","sourceName":"Wikipedia - Sukhothai","reviewedOn":"2026-12-28"}]},
{"slug":"kanchanaburi","name":"Kanchanaburi","region":"Kanchanaburi","country":"Thailand","kind":"city","lat":14.02,"lng":99.53,"zoom":12,"aliases":"River Kwai Bridge Kanchanaburi War Cemetery","guide":[{"intro":"Railway history and riverside walks meet in the hills west of Bangkok.","places":["River Kwai Bridge","Kanchanaburi War Cemetery"],"title":"Visiting Kanchanaburi with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Kanchanaburi","sourceName":"Wikipedia - Kanchanaburi","reviewedOn":"2026-12-28"}]},
{"slug":"new-york-city","name":"New York City","region":"New York","country":"United States","kind":"city","lat":40.71,"lng":-74.01,"zoom":12,"aliases":"Central Park Statue of Liberty USA","guide":[{"intro":"Five boroughs connect harbour landmarks, museums and neighbourhood parks.","places":["Central Park","Statue of Liberty"],"title":"Visiting New York City with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/New_York_City","sourceName":"Wikipedia - New York City","reviewedOn":"2026-12-28"}]},
{"slug":"san-francisco","name":"San Francisco","region":"California","country":"United States","kind":"city","lat":37.77,"lng":-122.42,"zoom":12,"aliases":"Golden Gate Bridge Alcatraz Island USA","guide":[{"intro":"Steep streets and cable cars lead down to a bay dotted with islands.","places":["Golden Gate Bridge","Alcatraz Island"],"title":"Visiting San Francisco with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/San_Francisco","sourceName":"Wikipedia - San Francisco","reviewedOn":"2026-12-28"}]},
{"slug":"los-angeles","name":"Los Angeles","region":"California","country":"United States","kind":"city","lat":34.05,"lng":-118.24,"zoom":12,"aliases":"Griffith Observatory Hollywood Walk of Fame USA","guide":[{"intro":"The Santa Monica Mountains divide a sprawling city of film studios and hillside trails.","places":["Griffith Observatory","Hollywood Walk of Fame"],"title":"Visiting Los Angeles with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Los_Angeles","sourceName":"Wikipedia - Los Angeles","reviewedOn":"2026-12-28"}]},
{"slug":"las-vegas","name":"Las Vegas","region":"Nevada","country":"United States","kind":"city","lat":36.17,"lng":-115.14,"zoom":12,"aliases":"Las Vegas Strip Fremont Street USA","guide":[{"intro":"Downtown neon signs and large resorts light up the Mojave Desert valley.","places":["Las Vegas Strip","Fremont Street"],"title":"Visiting Las Vegas with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Las_Vegas","sourceName":"Wikipedia - Las Vegas","reviewedOn":"2026-12-28"}]},
{"slug":"chicago","name":"Chicago","region":"Illinois","country":"United States","kind":"city","lat":41.88,"lng":-87.63,"zoom":12,"aliases":"Millennium Park Art Institute of Chicago USA","guide":[{"intro":"The Chicago River runs between architectural landmarks towards Lake Michigan.","places":["Millennium Park","Art Institute of Chicago"],"title":"Visiting Chicago with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Chicago","sourceName":"Wikipedia - Chicago","reviewedOn":"2026-12-28"}]},
{"slug":"miami","name":"Miami","region":"Florida","country":"United States","kind":"city","lat":25.76,"lng":-80.19,"zoom":12,"aliases":"Vizcaya Museum Wynwood Walls USA","guide":[{"intro":"Biscayne Bay borders neighbourhoods known for public art and Caribbean influences.","places":["Vizcaya Museum","Wynwood Walls"],"title":"Visiting Miami with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Miami","sourceName":"Wikipedia - Miami","reviewedOn":"2026-12-28"}]},
{"slug":"orlando","name":"Orlando","region":"Florida","country":"United States","kind":"city","lat":28.54,"lng":-81.38,"zoom":12,"aliases":"Lake Eola Park Walt Disney World USA","guide":[{"intro":"Central Florida's lakes surround a city known for large theme park resorts.","places":["Lake Eola Park","Walt Disney World"],"title":"Visiting Orlando with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Orlando,_Florida","sourceName":"Wikipedia - Orlando","reviewedOn":"2026-12-28"}]},
{"slug":"boston","name":"Boston","region":"Massachusetts","country":"United States","kind":"city","lat":42.36,"lng":-71.06,"zoom":12,"aliases":"Freedom Trail Boston Common USA","guide":[{"intro":"Historic walking routes link meeting houses and gardens near the harbour.","places":["Freedom Trail","Boston Common"],"title":"Visiting Boston with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Boston","sourceName":"Wikipedia - Boston","reviewedOn":"2026-12-28"}]},
{"slug":"washington-dc","name":"Washington DC","region":"District of Columbia","country":"United States","kind":"city","lat":38.91,"lng":-77.04,"zoom":12,"aliases":"National Mall Lincoln Memorial USA","guide":[{"intro":"Public memorials and national museums line the green space between the Capitol and the Potomac.","places":["National Mall","Lincoln Memorial"],"title":"Visiting Washington DC with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Washington,_D.C.","sourceName":"Wikipedia - Washington DC","reviewedOn":"2026-12-28"}]},
{"slug":"honolulu","name":"Honolulu","region":"Hawaii","country":"United States","kind":"city","lat":21.31,"lng":-157.86,"zoom":12,"aliases":"Waikiki Beach Diamond Head USA","guide":[{"intro":"A volcanic ridge rises behind the beaches of the Hawaiian capital.","places":["Waikiki Beach","Diamond Head"],"title":"Visiting Honolulu with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Honolulu","sourceName":"Wikipedia - Honolulu","reviewedOn":"2026-12-28"}]},
{"slug":"london","name":"London","region":"England","country":"United Kingdom","kind":"city","lat":51.51,"lng":-0.13,"zoom":12,"aliases":"Tower of London British Museum UK","guide":[{"intro":"The Thames connects historic markets and royal landmarks with contemporary galleries.","places":["Tower of London","British Museum"],"title":"Visiting London with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/London","sourceName":"Wikipedia - London","reviewedOn":"2026-12-28"}]},
{"slug":"edinburgh","name":"Edinburgh","region":"Scotland","country":"United Kingdom","kind":"city","lat":55.95,"lng":-3.19,"zoom":12,"aliases":"Edinburgh Castle Royal Mile UK","guide":[{"intro":"A volcanic ridge carries the old town from the castle towards Holyrood.","places":["Edinburgh Castle","Royal Mile"],"title":"Visiting Edinburgh with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Edinburgh","sourceName":"Wikipedia - Edinburgh","reviewedOn":"2026-12-28"}]},
{"slug":"bath","name":"Bath","region":"England","country":"United Kingdom","kind":"city","lat":51.38,"lng":-2.36,"zoom":12,"aliases":"Roman Baths Royal Crescent UK","guide":[{"intro":"Roman thermal baths and Georgian terraces sit in a bend of the River Avon.","places":["Roman Baths","Royal Crescent"],"title":"Visiting Bath with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Bath,_Somerset","sourceName":"Wikipedia - Bath","reviewedOn":"2026-12-28"}]},
{"slug":"oxford","name":"Oxford","region":"England","country":"United Kingdom","kind":"city","lat":51.75,"lng":-1.26,"zoom":12,"aliases":"Bodleian Library Ashmolean Museum UK","guide":[{"intro":"College courtyards and libraries line the streets between the Thames and Cherwell.","places":["Bodleian Library","Ashmolean Museum"],"title":"Visiting Oxford with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Oxford","sourceName":"Wikipedia - Oxford","reviewedOn":"2026-12-28"}]},
{"slug":"york","name":"York","region":"England","country":"United Kingdom","kind":"city","lat":53.96,"lng":-1.08,"zoom":12,"aliases":"York Minster The Shambles UK","guide":[{"intro":"Medieval walls encircle narrow lanes and a large Gothic cathedral.","places":["York Minster","The Shambles"],"title":"Visiting York with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/York","sourceName":"Wikipedia - York","reviewedOn":"2026-12-28"}]},
{"slug":"cambridge","name":"Cambridge","region":"England","country":"United Kingdom","kind":"city","lat":52.2,"lng":0.12,"zoom":12,"aliases":"King's College Chapel Fitzwilliam Museum UK","guide":[{"intro":"College gardens reach the River Cam where flat-bottomed punts pass beneath bridges.","places":["King's College Chapel","Fitzwilliam Museum"],"title":"Visiting Cambridge with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Cambridge","sourceName":"Wikipedia - Cambridge","reviewedOn":"2026-12-28"}]},
{"slug":"manchester","name":"Manchester","region":"England","country":"United Kingdom","kind":"city","lat":53.48,"lng":-2.24,"zoom":12,"aliases":"John Rylands Library Manchester Museum UK","guide":[{"intro":"Former mills and canals share the centre with music venues and galleries.","places":["John Rylands Library","Manchester Museum"],"title":"Visiting Manchester with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Manchester","sourceName":"Wikipedia - Manchester","reviewedOn":"2026-12-28"}]},
{"slug":"liverpool","name":"Liverpool","region":"England","country":"United Kingdom","kind":"city","lat":53.41,"lng":-2.99,"zoom":12,"aliases":"Royal Albert Dock Cavern Club UK","guide":[{"intro":"Restored docks along the Mersey tell stories of shipping and popular music.","places":["Royal Albert Dock","Cavern Club"],"title":"Visiting Liverpool with care","text":"Check local access before setting out. Stay on marked paths and carry your waste back with you.","source":"https://en.wikipedia.org/wiki/Liverpool","sourceName":"Wikipedia - Liverpool","reviewedOn":"2026-12-28"}]},
{"slug":"cardiff","name":"Cardiff","region":"Wales","country":"United Kingdom","kind":"city","lat":51.48,"lng":-3.18,"zoom":12,"aliases":"Cardiff Castle Cardiff Bay UK","guide":[{"intro":"The Welsh capital links a historic castle to a redeveloped waterfront.","places":["Cardiff Castle","Cardiff Bay"],"title":"Visiting Cardiff with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Cardiff","sourceName":"Wikipedia - Cardiff","reviewedOn":"2026-12-28"}]},
{"slug":"belfast","name":"Belfast","region":"Northern Ireland","country":"United Kingdom","kind":"city","lat":54.6,"lng":-5.93,"zoom":12,"aliases":"Titanic Belfast Belfast City Hall UK","guide":[{"intro":"The shipyards of the River Lagan shaped the history of Northern Ireland's capital.","places":["Titanic Belfast","Belfast City Hall"],"title":"Visiting Belfast with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Belfast","sourceName":"Wikipedia - Belfast","reviewedOn":"2026-12-28"}]},
{"slug":"sydney","name":"Sydney","region":"New South Wales","country":"Australia","kind":"city","lat":-33.87,"lng":151.21,"zoom":12,"aliases":"Sydney Opera House Bondi Beach","guide":[{"intro":"Harbour ferries pass the Opera House on the way to coastal neighbourhoods.","places":["Sydney Opera House","Bondi Beach"],"title":"Visiting Sydney with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Sydney","sourceName":"Wikipedia - Sydney","reviewedOn":"2026-12-28"}]},
{"slug":"melbourne","name":"Melbourne","region":"Victoria","country":"Australia","kind":"city","lat":-37.81,"lng":144.96,"zoom":12,"aliases":"Federation Square Queen Victoria Market","guide":[{"intro":"Laneways, markets and galleries spread out from the Yarra River.","places":["Federation Square","Queen Victoria Market"],"title":"Visiting Melbourne with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Melbourne","sourceName":"Wikipedia - Melbourne","reviewedOn":"2026-12-28"}]},
{"slug":"brisbane","name":"Brisbane","region":"Queensland","country":"Australia","kind":"city","lat":-27.47,"lng":153.03,"zoom":12,"aliases":"South Bank Parklands Story Bridge","guide":[{"intro":"The winding Brisbane River links parks and cultural venues by ferry.","places":["South Bank Parklands","Story Bridge"],"title":"Visiting Brisbane with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Brisbane","sourceName":"Wikipedia - Brisbane","reviewedOn":"2026-12-28"}]},
{"slug":"cairns","name":"Cairns","region":"Queensland","country":"Australia","kind":"city","lat":-16.92,"lng":145.77,"zoom":12,"aliases":"Cairns Esplanade Great Barrier Reef","guide":[{"intro":"A tropical port between the rainforest of northern Queensland and offshore reefs.","places":["Cairns Esplanade","Great Barrier Reef"],"title":"Visiting Cairns with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Cairns","sourceName":"Wikipedia - Cairns","reviewedOn":"2026-12-28"}]},
{"slug":"perth","name":"Perth","region":"Western Australia","country":"Australia","kind":"city","lat":-31.95,"lng":115.86,"zoom":12,"aliases":"Kings Park Elizabeth Quay","guide":[{"intro":"The Swan River widens below gardens and the central waterfront.","places":["Kings Park","Elizabeth Quay"],"title":"Visiting Perth with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Perth","sourceName":"Wikipedia - Perth","reviewedOn":"2026-12-28"}]},
{"slug":"adelaide","name":"Adelaide","region":"South Australia","country":"Australia","kind":"city","lat":-34.93,"lng":138.6,"zoom":12,"aliases":"Adelaide Central Market Adelaide Botanic Garden","guide":[{"intro":"Parklands ring the South Australian capital and its busy food markets.","places":["Adelaide Central Market","Adelaide Botanic Garden"],"title":"Visiting Adelaide with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Adelaide","sourceName":"Wikipedia - Adelaide","reviewedOn":"2026-12-28"}]},
{"slug":"hobart","name":"Hobart","region":"Tasmania","country":"Australia","kind":"city","lat":-42.88,"lng":147.33,"zoom":12,"aliases":"Salamanca Place Mount Wellington","guide":[{"intro":"Sandstone warehouses line the waterfront below the slopes of kunanyi.","places":["Salamanca Place","Mount Wellington"],"title":"Visiting Hobart with care","text":"Check local access before setting out. Stay on marked paths and carry your waste back with you.","source":"https://en.wikipedia.org/wiki/Hobart","sourceName":"Wikipedia - Hobart","reviewedOn":"2026-12-28"}]},
{"slug":"canberra","name":"Canberra","region":"Australian Capital Territory","country":"Australia","kind":"city","lat":-35.28,"lng":149.13,"zoom":12,"aliases":"Parliament House National Gallery of Australia","guide":[{"intro":"National museums and government buildings surround Lake Burley Griffin.","places":["Parliament House","National Gallery of Australia"],"title":"Visiting Canberra with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Canberra","sourceName":"Wikipedia - Canberra","reviewedOn":"2026-12-28"}]},
{"slug":"gold-coast","name":"Gold Coast","region":"Queensland","country":"Australia","kind":"city","lat":-28,"lng":153.43,"zoom":12,"aliases":"Surfers Paradise Burleigh Heads","guide":[{"intro":"Long surf beaches border a hinterland of rainforest and waterfalls.","places":["Surfers Paradise","Burleigh Heads"],"title":"Visiting Gold Coast with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Gold_Coast,_Queensland","sourceName":"Wikipedia - Gold Coast","reviewedOn":"2026-12-28"}]},
{"slug":"darwin","name":"Darwin","region":"Northern Territory","country":"Australia","kind":"city","lat":-12.46,"lng":130.84,"zoom":12,"aliases":"Mindil Beach Darwin Waterfront","guide":[{"intro":"A tropical harbour city shaped by the Timor Sea and outdoor markets.","places":["Mindil Beach","Darwin Waterfront"],"title":"Visiting Darwin with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Darwin,_Northern_Territory","sourceName":"Wikipedia - Darwin","reviewedOn":"2026-12-28"}]},
{"slug":"madrid","name":"Madrid","region":"Community of Madrid","country":"Spain","kind":"city","lat":40.42,"lng":-3.7,"zoom":12,"aliases":"Prado Museum Retiro Park","guide":[{"intro":"Art museums and tree-lined boulevards lead into grand public squares.","places":["Prado Museum","Retiro Park"],"title":"Visiting Madrid with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Madrid","sourceName":"Wikipedia - Madrid","reviewedOn":"2026-12-28"}]},
{"slug":"barcelona","name":"Barcelona","region":"Catalonia","country":"Spain","kind":"city","lat":41.39,"lng":2.17,"zoom":12,"aliases":"Sagrada Familia Park Guell","guide":[{"intro":"Modernist buildings fill the neighbourhoods between the hills and the Mediterranean.","places":["Sagrada Familia","Park Guell"],"title":"Visiting Barcelona with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Barcelona","sourceName":"Wikipedia - Barcelona","reviewedOn":"2026-12-28"}]},
{"slug":"seville","name":"Seville","region":"Andalusia","country":"Spain","kind":"city","lat":37.39,"lng":-5.99,"zoom":12,"aliases":"Royal Alcazar Plaza de Espana","guide":[{"intro":"Orange trees and tiled courtyards line the old streets beside the Guadalquivir.","places":["Royal Alcazar","Plaza de Espana"],"title":"Visiting Seville with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Seville","sourceName":"Wikipedia - Seville","reviewedOn":"2026-12-28"}]},
{"slug":"granada","name":"Granada","region":"Andalusia","country":"Spain","kind":"city","lat":37.18,"lng":-3.6,"zoom":12,"aliases":"Alhambra Albaicin","guide":[{"intro":"The Sierra Nevada forms a backdrop to the palaces and hillside lanes of Granada.","places":["Alhambra","Albaicin"],"title":"Visiting Granada with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Granada","sourceName":"Wikipedia - Granada","reviewedOn":"2026-12-28"}]},
{"slug":"valencia","name":"Valencia","region":"Valencian Community","country":"Spain","kind":"city","lat":39.47,"lng":-0.38,"zoom":12,"aliases":"City of Arts and Sciences Central Market","guide":[{"intro":"A former riverbed turned park cuts through this Mediterranean port.","places":["City of Arts and Sciences","Central Market"],"title":"Visiting Valencia with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Valencia","sourceName":"Wikipedia - Valencia","reviewedOn":"2026-12-28"}]},
{"slug":"bilbao","name":"Bilbao","region":"Basque Country","country":"Spain","kind":"city","lat":43.26,"lng":-2.93,"zoom":12,"aliases":"Guggenheim Museum Bilbao Casco Viejo","guide":[{"intro":"The Nervion riverfront connects the industrial past to contemporary architecture.","places":["Guggenheim Museum Bilbao","Casco Viejo"],"title":"Visiting Bilbao with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Bilbao","sourceName":"Wikipedia - Bilbao","reviewedOn":"2026-12-28"}]},
{"slug":"malaga","name":"Malaga","region":"Andalusia","country":"Spain","kind":"city","lat":36.72,"lng":-4.42,"zoom":12,"aliases":"Alcazaba Picasso Museum","guide":[{"intro":"Beaches and Moorish fortifications flank the birthplace of Pablo Picasso.","places":["Alcazaba","Picasso Museum"],"title":"Visiting Malaga with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Malaga","sourceName":"Wikipedia - Malaga","reviewedOn":"2026-12-28"}]},
{"slug":"cordoba","name":"Cordoba","region":"Andalusia","country":"Spain","kind":"city","lat":37.89,"lng":-4.78,"zoom":12,"aliases":"Mosque-Cathedral of Cordoba Roman Bridge","guide":[{"intro":"Flower-filled patios and layered architecture overlook the Guadalquivir.","places":["Mosque-Cathedral of Cordoba","Roman Bridge"],"title":"Visiting Cordoba with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Cordoba,_Spain","sourceName":"Wikipedia - Cordoba","reviewedOn":"2026-12-28"}]},
{"slug":"toledo","name":"Toledo","region":"Castilla-La Mancha","country":"Spain","kind":"city","lat":39.86,"lng":-4.03,"zoom":12,"aliases":"Toledo Cathedral Alcazar of Toledo","guide":[{"intro":"The Tagus wraps around a hilltop city with Jewish, Christian and Muslim heritage.","places":["Toledo Cathedral","Alcazar of Toledo"],"title":"Visiting Toledo with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Toledo,_Spain","sourceName":"Wikipedia - Toledo","reviewedOn":"2026-12-28"}]},
{"slug":"palma","name":"Palma","region":"Balearic Islands","country":"Spain","kind":"city","lat":39.57,"lng":2.65,"zoom":12,"aliases":"Palma Cathedral Bellver Castle","guide":[{"intro":"A Gothic cathedral rises above the harbour of Mallorca's capital.","places":["Palma Cathedral","Bellver Castle"],"title":"Visiting Palma with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Palma_de_Mallorca","sourceName":"Wikipedia - Palma","reviewedOn":"2026-12-28"}]},
{"slug":"berlin","name":"Berlin","region":"Berlin","country":"Germany","kind":"city","lat":52.52,"lng":13.41,"zoom":12,"aliases":"Brandenburg Gate Museum Island","guide":[{"intro":"Memorials and museums trace the history of a once-divided capital.","places":["Brandenburg Gate","Museum Island"],"title":"Visiting Berlin with care","text":"Take litter back from the waterfront. Use marked access paths and keep food and plastic away from wildlife.","source":"https://en.wikipedia.org/wiki/Berlin","sourceName":"Wikipedia - Berlin","reviewedOn":"2026-12-28"}]},
{"slug":"munich","name":"Munich","region":"Bavaria","country":"Germany","kind":"city","lat":48.14,"lng":11.58,"zoom":12,"aliases":"Marienplatz English Garden","guide":[{"intro":"Bavaria's capital combines lively public squares with extensive riverside gardens.","places":["Marienplatz","English Garden"],"title":"Visiting Munich with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Munich","sourceName":"Wikipedia - Munich","reviewedOn":"2026-12-28"}]},
{"slug":"hamburg","name":"Hamburg","region":"Hamburg","country":"Germany","kind":"city","lat":53.55,"lng":9.99,"zoom":12,"aliases":"Speicherstadt Elbphilharmonie","guide":[{"intro":"Warehouse canals and the Elbe waterfront reveal a long maritime history.","places":["Speicherstadt","Elbphilharmonie"],"title":"Visiting Hamburg with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Hamburg","sourceName":"Wikipedia - Hamburg","reviewedOn":"2026-12-28"}]},
{"slug":"cologne","name":"Cologne","region":"North Rhine-Westphalia","country":"Germany","kind":"city","lat":50.94,"lng":6.96,"zoom":12,"aliases":"Cologne Cathedral Hohenzollern Bridge","guide":[{"intro":"Gothic towers overlook the Rhine and its busy river crossings.","places":["Cologne Cathedral","Hohenzollern Bridge"],"title":"Visiting Cologne with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Cologne","sourceName":"Wikipedia - Cologne","reviewedOn":"2026-12-28"}]},
{"slug":"frankfurt","name":"Frankfurt","region":"Hesse","country":"Germany","kind":"city","lat":50.11,"lng":8.68,"zoom":12,"aliases":"Romerberg Stadel Museum","guide":[{"intro":"Restored market houses contrast with the high-rise skyline along the Main.","places":["Romerberg","Stadel Museum"],"title":"Visiting Frankfurt with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Frankfurt","sourceName":"Wikipedia - Frankfurt","reviewedOn":"2026-12-28"}]},
{"slug":"dresden","name":"Dresden","region":"Saxony","country":"Germany","kind":"city","lat":51.05,"lng":13.74,"zoom":12,"aliases":"Frauenkirche Zwinger","guide":[{"intro":"The rebuilt old town is known for Baroque palaces and art collections.","places":["Frauenkirche","Zwinger"],"title":"Visiting Dresden with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Dresden","sourceName":"Wikipedia - Dresden","reviewedOn":"2026-12-28"}]},
{"slug":"heidelberg","name":"Heidelberg","region":"Baden-Wurttemberg","country":"Germany","kind":"city","lat":49.41,"lng":8.69,"zoom":12,"aliases":"Heidelberg Castle Old Bridge","guide":[{"intro":"A ruined castle overlooks the Neckar and a historic university district.","places":["Heidelberg Castle","Old Bridge"],"title":"Visiting Heidelberg with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Heidelberg","sourceName":"Wikipedia - Heidelberg","reviewedOn":"2026-12-28"}]},
{"slug":"nuremberg","name":"Nuremberg","region":"Bavaria","country":"Germany","kind":"city","lat":49.45,"lng":11.08,"zoom":12,"aliases":"Nuremberg Castle Hauptmarkt","guide":[{"intro":"Medieval walls and a hilltop castle surround the old trading centre.","places":["Nuremberg Castle","Hauptmarkt"],"title":"Visiting Nuremberg with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Nuremberg","sourceName":"Wikipedia - Nuremberg","reviewedOn":"2026-12-28"}]},
{"slug":"stuttgart","name":"Stuttgart","region":"Baden-Wurttemberg","country":"Germany","kind":"city","lat":48.78,"lng":9.18,"zoom":12,"aliases":"Schlossplatz Mercedes-Benz Museum","guide":[{"intro":"Vineyards and wooded hills surround a city closely connected with automotive design.","places":["Schlossplatz","Mercedes-Benz Museum"],"title":"Visiting Stuttgart with care","text":"Check opening days before travelling. Respect photography restrictions and leave historic walls, displays and garden beds untouched.","source":"https://en.wikipedia.org/wiki/Stuttgart","sourceName":"Wikipedia - Stuttgart","reviewedOn":"2026-12-28"}]},
{"slug":"leipzig","name":"Leipzig","region":"Saxony","country":"Germany","kind":"city","lat":51.34,"lng":12.37,"zoom":12,"aliases":"St Thomas Church Monument to the Battle of the Nations","guide":[{"intro":"Historic music venues and covered shopping passages fill the old trade fair city.","places":["St Thomas Church","Monument to the Battle of the Nations"],"title":"Visiting Leipzig with care","text":"Use shared transport between neighbourhoods where possible. Keep entrances clear and ask residents before photographing people.","source":"https://en.wikipedia.org/wiki/Leipzig","sourceName":"Wikipedia - Leipzig","reviewedOn":"2026-12-28"}]}
]
$catalog$::jsonb) AS d(slug text,name text,region text,country text,kind text,lat float8,lng float8,zoom int,image text,featured int,aliases text,guide jsonb)
ON CONFLICT(slug) DO NOTHING;

-- Preserve custom photos when upgrading existing installations.
UPDATE destinations AS d SET image = media.url
FROM (VALUES
  ('manali', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414636/tredit/catalog/manali-6557674b4ca8.jpg', 'https://images.unsplash.com/photo-1626621341517-bbf3d9990a23?w=800&q=80'),
  ('goa', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414627/tredit/catalog/goa-8dca426610af.jpg', 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=800&q=80'),
  ('jaipur', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414651/tredit/catalog/jaipur-48aa668a315e.jpg', 'https://images.unsplash.com/photo-1477587458883-47145ed94245?w=800&q=80'),
  ('kerala', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414652/tredit/catalog/kerala-22995c4c5ca7.jpg', 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?w=800&q=80'),
  ('rishikesh', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414646/tredit/catalog/rishikesh-a2dd5756c89c.jpg', 'https://images.unsplash.com/photo-1582510003544-4d00b7f74220?w=800&q=80'),
  ('ladakh', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414633/tredit/catalog/ladakh-867773806462.jpg', 'https://images.unsplash.com/photo-1537996194471-e657df975ab4?w=800&q=80'),
  ('palolem', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414643/tredit/catalog/palolem-9f90b313e7c4.jpg', NULL),
  ('hawa-mahal', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414629/tredit/catalog/hawa-mahal-60110dab384a.jpg', NULL),
  ('alappuzha', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414615/tredit/catalog/alappuzha-63d1a8d85a48.jpg', NULL),
  ('jagatsukh', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414631/tredit/catalog/jagatsukh-a6e97bbf32bc.jpg', NULL),
  ('agra', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414652/tredit/catalog/taj-091bfc18d322.jpg', NULL),
  ('varanasi', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414650/tredit/catalog/varanasi-0e1c76c9dff5.jpg', NULL),
  ('mysuru', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414639/tredit/catalog/mysuru-962080970032.jpg', NULL),
  ('darjeeling', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414624/tredit/catalog/darjeeling-2a57e60af1b5.jpg', NULL),
  ('shimla', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414647/tredit/catalog/shimla-81c6e504eb42.jpg', NULL),
  ('udaipur', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414650/tredit/catalog/udaipur-316e3b91f259.jpg', NULL),
  ('jodhpur', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414631/tredit/catalog/jodhpur-fc7dd9d6e04f.jpg', NULL),
  ('amaravati', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414616/tredit/catalog/amaravati-dc615fb51f0c.jpg', NULL),
  ('visakhapatnam', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414651/tredit/catalog/visakhapatnam-42df673e5fb3.jpg', NULL),
  ('tawang', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414649/tredit/catalog/tawang-d44aa1ed2fdd.jpg', NULL),
  ('guwahati', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414628/tredit/catalog/guwahati-b928ef6a89be.jpg', NULL),
  ('bodh-gaya', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414619/tredit/catalog/bodh-gaya-3b2f4f09dd7b.jpg', NULL),
  ('jagdalpur', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414631/tredit/catalog/jagdalpur-0e6396066f40.jpg', NULL),
  ('panaji', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414643/tredit/catalog/panaji-50fc2266e57e.jpg', NULL),
  ('ahmedabad', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414614/tredit/catalog/ahmedabad-275bf270c565.jpg', NULL),
  ('dwarka', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414625/tredit/catalog/dwarka-bceb416a1b1a.jpg', NULL),
  ('kurukshetra', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414633/tredit/catalog/kurukshetra-26173ef5315e.jpg', NULL),
  ('dharamshala', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414624/tredit/catalog/dharamshala-2d16f5de392c.jpg', NULL),
  ('ranchi', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414645/tredit/catalog/ranchi-71bbf6b04c4c.jpg', NULL),
  ('hampi', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414628/tredit/catalog/hampi-aae6443b5f48.jpg', NULL),
  ('bengaluru', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414618/tredit/catalog/bengaluru-d139d5fa0d2b.jpg', NULL),
  ('kochi', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414633/tredit/catalog/kochi-d723bf1d370e.jpg', NULL),
  ('munnar', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414639/tredit/catalog/munnar-103173563de5.jpg', NULL),
  ('khajuraho', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414632/tredit/catalog/khajuraho-4e35b25428b6.jpg', NULL),
  ('bhopal', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414619/tredit/catalog/bhopal-b22835fe4cab.jpg', NULL),
  ('mumbai', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414638/tredit/catalog/mumbai-479c7b3cf8fe.jpg', NULL),
  ('pune', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414645/tredit/catalog/pune-2af0ad12fe3b.jpg', NULL),
  ('imphal', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414630/tredit/catalog/imphal-1e59f27c0e2a.jpg', NULL),
  ('shillong', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414647/tredit/catalog/shillong-6deb2456654c.jpg', NULL),
  ('cherrapunji', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414622/tredit/catalog/cherrapunji-a7aa5d1659de.jpg', NULL),
  ('aizawl', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414615/tredit/catalog/aizawl-799dcf07291d.jpg', NULL),
  ('kohima', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414633/tredit/catalog/kohima-cc4ab469a556.jpg', NULL),
  ('puri', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414645/tredit/catalog/puri-3bc8009e8cf7.jpg', NULL),
  ('bhubaneswar', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414619/tredit/catalog/bhubaneswar-186126e2a703.jpg', NULL),
  ('amritsar', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414616/tredit/catalog/amritsar-63e962f377ea.jpg', NULL),
  ('jaisalmer', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414631/tredit/catalog/jaisalmer-aede2ddf8673.jpg', NULL),
  ('pushkar', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414645/tredit/catalog/pushkar-80efabf2cda8.jpg', NULL),
  ('gangtok', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414626/tredit/catalog/gangtok-69255cef236c.jpg', NULL),
  ('chennai', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414622/tredit/catalog/chennai-15b69201b862.jpg', NULL),
  ('madurai', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414636/tredit/catalog/madurai-3d45997ee069.jpg', NULL),
  ('ooty', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414641/tredit/catalog/ooty-ac163dee1b92.jpg', NULL),
  ('hyderabad', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414630/tredit/catalog/hyderabad-4a946c6810dc.jpg', NULL),
  ('agartala', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414614/tredit/catalog/agartala-94ffbfd5dddc.jpg', NULL),
  ('ayodhya', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414617/tredit/catalog/ayodhya-9b120dfdecdb.jpg', NULL),
  ('nainital', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414639/tredit/catalog/nainital-1051f8bea476.jpg', NULL),
  ('mussoorie', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414639/tredit/catalog/mussoorie-2dd6cebc0fe0.jpg', NULL),
  ('kolkata', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414633/tredit/catalog/kolkata-2980e52d1933.jpg', NULL),
  ('new-delhi', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414640/tredit/catalog/new-delhi-78b13f6a8626.jpg', NULL),
  ('srinagar', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414648/tredit/catalog/srinagar-58a351a872ce.jpg', NULL),
  ('gulmarg', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414627/tredit/catalog/gulmarg-b301864a9b13.jpg', NULL),
  ('leh', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414634/tredit/catalog/leh-3bf269cb43dc.jpg', NULL),
  ('puducherry', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414644/tredit/catalog/puducherry-0a8ea62d2b16.jpg', NULL),
  ('chandigarh', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414622/tredit/catalog/chandigarh-a5ce3495e3bd.jpg', NULL),
  ('port-blair', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414644/tredit/catalog/port-blair-dc8136a0df95.jpg', NULL),
  ('diu', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414625/tredit/catalog/diu-7dd823dc68c2.jpg', NULL),
  ('kavaratti', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414632/tredit/catalog/kavaratti-abf8ea84d349.jpg', NULL),
  ('tokyo', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414649/tredit/catalog/tokyo-15c9c661ce18.jpg', NULL),
  ('kyoto', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414652/tredit/catalog/japan-d704c8b939c2.jpg', NULL),
  ('osaka', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414642/tredit/catalog/osaka-a47a30c51d3f.jpg', NULL),
  ('nara', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414640/tredit/catalog/nara-9a3a15c075ed.jpg', NULL),
  ('hiroshima', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414629/tredit/catalog/hiroshima-e377090391ac.jpg', NULL),
  ('sapporo', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414646/tredit/catalog/sapporo-e807bb5e3975.jpg', NULL),
  ('hakone', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414628/tredit/catalog/hakone-8101d244fee7.jpg', NULL),
  ('kanazawa', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414632/tredit/catalog/kanazawa-79ca0d737d6d.jpg', NULL),
  ('nikko', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414641/tredit/catalog/nikko-5c96c9d151a9.jpg', NULL),
  ('fukuoka', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414626/tredit/catalog/fukuoka-28babee79bcd.jpg', NULL),
  ('paris', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414652/tredit/catalog/paris-f63efeae23a7.jpg', NULL),
  ('nice', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414641/tredit/catalog/nice-934393aacf6e.jpg', NULL),
  ('lyon', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414635/tredit/catalog/lyon-398149d87874.jpg', NULL),
  ('marseille', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414637/tredit/catalog/marseille-52ffe0a93d43.jpg', NULL),
  ('bordeaux', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414620/tredit/catalog/bordeaux-7cfd35cae8ef.jpg', NULL),
  ('strasbourg', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414648/tredit/catalog/strasbourg-a0e847dd066c.jpg', NULL),
  ('versailles', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414651/tredit/catalog/versailles-d7344973d823.jpg', NULL),
  ('annecy', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414616/tredit/catalog/annecy-785282491334.jpg', NULL),
  ('avignon', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414616/tredit/catalog/avignon-ce7dfba412ea.jpg', NULL),
  ('chamonix', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414622/tredit/catalog/chamonix-713febf485f0.jpg', NULL),
  ('rome', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414646/tredit/catalog/rome-c2a2b982063c.jpg', NULL),
  ('florence', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414626/tredit/catalog/florence-2e33b0a0f646.jpg', NULL),
  ('venice', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414650/tredit/catalog/venice-a0b5242c3cc1.jpg', NULL),
  ('milan', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414638/tredit/catalog/milan-9d254ec0d264.jpg', NULL),
  ('naples', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414639/tredit/catalog/naples-cd9d6065131b.jpg', NULL),
  ('pisa', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414644/tredit/catalog/pisa-cab012d41dbe.jpg', NULL),
  ('bologna', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414620/tredit/catalog/bologna-cd1986f48f34.jpg', NULL),
  ('verona', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414650/tredit/catalog/verona-8ffd82c76cc6.jpg', NULL),
  ('palermo', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414642/tredit/catalog/palermo-b4467619129b.jpg', NULL),
  ('amalfi', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414615/tredit/catalog/amalfi-22b301bef576.jpg', NULL),
  ('bangkok', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414617/tredit/catalog/bangkok-b2326f6aeca9.jpg', NULL),
  ('chiang-mai', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414622/tredit/catalog/chiang-mai-e74d998be61d.jpg', NULL),
  ('phuket', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414644/tredit/catalog/phuket-4edee739fdb9.jpg', NULL),
  ('krabi', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414633/tredit/catalog/krabi-0c44480b8f26.jpg', NULL),
  ('pattaya', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414643/tredit/catalog/pattaya-1b0658cfef4b.jpg', NULL),
  ('ayutthaya', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414617/tredit/catalog/ayutthaya-5a2a562d357e.jpg', NULL),
  ('chiang-rai', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414623/tredit/catalog/chiang-rai-bfc5ac4077af.jpg', NULL),
  ('hua-hin', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414630/tredit/catalog/hua-hin-e96a7d84c410.jpg', NULL),
  ('sukhothai', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414648/tredit/catalog/sukhothai-ad7dfb0e9be0.jpg', NULL),
  ('kanchanaburi', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414632/tredit/catalog/kanchanaburi-74e93a0a6759.jpg', NULL),
  ('new-york-city', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414640/tredit/catalog/new-york-city-bca337e4350d.jpg', NULL),
  ('san-francisco', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414646/tredit/catalog/san-francisco-fff885ac7e32.jpg', NULL),
  ('los-angeles', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414635/tredit/catalog/los-angeles-6e5ea8e0bda2.jpg', NULL),
  ('las-vegas', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414634/tredit/catalog/las-vegas-6d7e7da89e35.jpg', NULL),
  ('chicago', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414623/tredit/catalog/chicago-814791f125af.jpg', NULL),
  ('miami', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414637/tredit/catalog/miami-84b4aac52197.jpg', NULL),
  ('orlando', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414641/tredit/catalog/orlando-9bdd57b9d7bb.jpg', NULL),
  ('boston', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414620/tredit/catalog/boston-737e24884636.jpg', NULL),
  ('washington-dc', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414651/tredit/catalog/washington-dc-0fcfd3e1c4e3.jpg', NULL),
  ('honolulu', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414630/tredit/catalog/honolulu-d6ac920fbdf8.jpg', NULL),
  ('london', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414635/tredit/catalog/london-61108334960d.jpg', NULL),
  ('edinburgh', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414625/tredit/catalog/edinburgh-1fb26369bb23.jpg', NULL),
  ('bath', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414618/tredit/catalog/bath-e6b7e1b2eff0.jpg', NULL),
  ('oxford', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414642/tredit/catalog/oxford-3b3c386b0d16.jpg', NULL),
  ('york', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414651/tredit/catalog/york-3cfb85fcf8aa.jpg', NULL),
  ('cambridge', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414621/tredit/catalog/cambridge-7ecaa270245c.jpg', NULL),
  ('manchester', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414637/tredit/catalog/manchester-d75b780f0a81.jpg', NULL),
  ('liverpool', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414634/tredit/catalog/liverpool-7fa3ed4984d2.jpg', NULL),
  ('cardiff', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414621/tredit/catalog/cardiff-5af73cff2b2d.jpg', NULL),
  ('belfast', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414618/tredit/catalog/belfast-836f50d8db27.jpg', NULL),
  ('sydney', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414649/tredit/catalog/sydney-1dafda115e8f.jpg', NULL),
  ('melbourne', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414637/tredit/catalog/melbourne-a7c7f26bc55c.jpg', NULL),
  ('brisbane', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414620/tredit/catalog/brisbane-7747a595db6d.jpg', NULL),
  ('cairns', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414621/tredit/catalog/cairns-3b6356f55dde.jpg', NULL),
  ('perth', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414643/tredit/catalog/perth-6155860e3f17.jpg', NULL),
  ('adelaide', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414606/tredit/catalog/adelaide-5a3f7f463850.jpg', NULL),
  ('hobart', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414629/tredit/catalog/hobart-fe36a3130453.jpg', NULL),
  ('canberra', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414621/tredit/catalog/canberra-b1741fdbed6b.jpg', NULL),
  ('gold-coast', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414627/tredit/catalog/gold-coast-3c3a1180911a.jpg', NULL),
  ('darwin', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414624/tredit/catalog/darwin-7b2c569ab2fa.jpg', NULL),
  ('madrid', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414636/tredit/catalog/madrid-0bebab466834.jpg', NULL),
  ('barcelona', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414618/tredit/catalog/barcelona-0731fffbf53b.jpg', NULL),
  ('seville', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414647/tredit/catalog/seville-ecd872c1d1e1.jpg', NULL),
  ('granada', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414627/tredit/catalog/granada-69c24a86426e.jpg', NULL),
  ('valencia', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414650/tredit/catalog/valencia-66cb21786668.jpg', NULL),
  ('bilbao', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414619/tredit/catalog/bilbao-6d8e5def9782.jpg', NULL),
  ('malaga', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414636/tredit/catalog/malaga-c22a121a9eeb.jpg', NULL),
  ('cordoba', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414624/tredit/catalog/cordoba-52340829a538.jpg', NULL),
  ('toledo', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414649/tredit/catalog/toledo-bb99d275e177.jpg', NULL),
  ('palma', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414642/tredit/catalog/palma-0242b2ba022a.jpg', NULL),
  ('berlin', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414618/tredit/catalog/berlin-728f46d8c6c9.jpg', NULL),
  ('munich', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414638/tredit/catalog/munich-dfcaa4b1a63a.jpg', NULL),
  ('hamburg', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414628/tredit/catalog/hamburg-9b4510626ebc.jpg', NULL),
  ('cologne', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414623/tredit/catalog/cologne-da1d33fcc8a9.jpg', NULL),
  ('frankfurt', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414626/tredit/catalog/frankfurt-ae6d4196ddb7.jpg', NULL),
  ('dresden', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414625/tredit/catalog/dresden-571f869996af.jpg', NULL),
  ('heidelberg', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414629/tredit/catalog/heidelberg-f1638ce56fc8.jpg', NULL),
  ('nuremberg', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414641/tredit/catalog/nuremberg-0abf2add056f.jpg', NULL),
  ('stuttgart', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414648/tredit/catalog/stuttgart-55a4afc7874f.jpg', NULL),
  ('leipzig', 'https://res.cloudinary.com/dxb3bxi5u/image/upload/v1798414634/tredit/catalog/leipzig-3bef66623383.jpg', NULL)
) AS media(slug, url, previous_url)
WHERE d.slug = media.slug AND (d.image IS NULL OR d.image = media.previous_url);

ALTER TABLE public.travellers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.travellers FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.travellers TO service_role;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trips FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.trips TO service_role;
ALTER TABLE public.pins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pins FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pins TO service_role;
ALTER TABLE public.planned_stops ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.planned_stops FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.planned_stops TO service_role;
ALTER TABLE public.photo_cleanup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.photo_cleanup FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.photo_cleanup TO service_role;
ALTER TABLE public.route_points ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.route_points FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.route_points TO service_role;
ALTER TABLE public.sync_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sync_receipts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sync_receipts TO service_role;
ALTER TABLE public.helpful ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.helpful FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.helpful TO service_role;
ALTER TABLE public.tip_confirmations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tip_confirmations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tip_confirmations TO service_role;
ALTER TABLE public.helpful_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.helpful_notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.helpful_notifications TO service_role;
ALTER TABLE public.recognition_activity ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recognition_activity FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recognition_activity TO service_role;
ALTER TABLE public.recognition_signals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.recognition_signals FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recognition_signals TO service_role;
ALTER TABLE public.moderators ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.moderators FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.moderators TO service_role;
ALTER TABLE public.community_spots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.community_spots FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_spots TO service_role;
ALTER TABLE public.tip_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tip_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tip_reports TO service_role;
ALTER TABLE public.tip_appeals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tip_appeals FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tip_appeals TO service_role;
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.follows FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.follows TO service_role;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.bookmarks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bookmarks TO service_role;
ALTER TABLE public.shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shares FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shares TO service_role;
ALTER TABLE public.destinations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.destinations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.destinations TO service_role;
ALTER TABLE public.saved_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.saved_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.saved_entries TO service_role;
ALTER TABLE public.traveller_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.traveller_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.traveller_profiles TO service_role;
ALTER TABLE public.personal_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.personal_visits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_visits TO service_role;
ALTER TABLE public.traveller_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.traveller_blocks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.traveller_blocks TO service_role;
ALTER TABLE public.traveller_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.traveller_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.traveller_reports TO service_role;
ALTER TABLE public.diary_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.diary_links FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.diary_links TO service_role;
ALTER TABLE public.plan_collaborators ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_collaborators FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.plan_collaborators TO service_role;
ALTER TABLE public.interaction_feedback ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.interaction_feedback FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.interaction_feedback TO service_role;
ALTER TABLE public.account_deletions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_deletions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.account_deletions TO service_role;
REVOKE EXECUTE ON FUNCTION public.can_interact(text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.can_interact(text,text) TO service_role;
