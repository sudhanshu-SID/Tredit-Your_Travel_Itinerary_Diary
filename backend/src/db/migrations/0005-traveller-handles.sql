CREATE SEQUENCE traveller_handle_number START 1001;
ALTER TABLE travellers ADD COLUMN handle text NOT NULL DEFAULT ('traveller_' || nextval('traveller_handle_number')::text)
  CONSTRAINT traveller_handle_format CHECK (handle ~ '^[a-z][a-z0-9_]{2,29}$')
  CONSTRAINT traveller_handle_unique UNIQUE;
ALTER SEQUENCE traveller_handle_number OWNED BY travellers.handle;
