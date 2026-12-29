CREATE TABLE companion_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner text NOT NULL UNIQUE REFERENCES travellers ON DELETE CASCADE,
  trip uuid NOT NULL UNIQUE REFERENCES trips ON DELETE CASCADE,
  city text NOT NULL,
  first_day date NOT NULL,
  last_day date NOT NULL,
  flexible boolean NOT NULL,
  party int NOT NULL CHECK (party BETWEEN 1 AND 2),
  interests text[] NOT NULL,
  activity text,
  event_day date,
  seats int NOT NULL CHECK (seats BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (last_day-first_day BETWEEN 0 AND 30),
  CHECK (event_day BETWEEN first_day AND last_day)
);
CREATE INDEX companion_search ON companion_cards(city,last_day,first_day);

CREATE TABLE companion_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender uuid NOT NULL REFERENCES companion_cards ON DELETE CASCADE,
  recipient uuid NOT NULL REFERENCES companion_cards ON DELETE CASCADE,
  adventure boolean NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','accepted','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sender<>recipient)
);
CREATE UNIQUE INDEX companion_pair ON companion_links(least(sender,recipient),greatest(sender,recipient));
CREATE INDEX companion_inbox ON companion_links(recipient,state);
CREATE INDEX companion_outbox ON companion_links(sender,state);

CREATE TABLE companion_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread uuid NOT NULL REFERENCES companion_links ON DELETE CASCADE,
  author text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 800),
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX companion_history ON companion_messages(thread,sent_at DESC);

-- Quotas survive withdrawing and reposting a card.
CREATE TABLE companion_limits (
  traveller text NOT NULL REFERENCES travellers ON DELETE CASCADE,
  action text NOT NULL,
  bucket timestamptz NOT NULL,
  used int NOT NULL,
  PRIMARY KEY(traveller,action)
);

-- A changed itinerary must never publish revised plans without fresh consent.
CREATE FUNCTION withdraw_companion_card() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM companion_cards WHERE trip=OLD.id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER changed_companion_trip AFTER UPDATE ON trips FOR EACH ROW
WHEN (NEW.status='archived' OR NEW.owner<>OLD.owner OR NEW.destination<>OLD.destination
  OR NEW.planned_start IS DISTINCT FROM OLD.planned_start OR NEW.planned_days IS DISTINCT FROM OLD.planned_days)
EXECUTE FUNCTION withdraw_companion_card();

ALTER TABLE public.companion_cards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.companion_cards FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.companion_cards TO service_role;
ALTER TABLE public.companion_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.companion_links FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.companion_links TO service_role;
ALTER TABLE public.companion_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.companion_messages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.companion_messages TO service_role;
ALTER TABLE public.companion_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.companion_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.companion_limits TO service_role;
REVOKE EXECUTE ON FUNCTION public.withdraw_companion_card() FROM PUBLIC, anon, authenticated;
