ALTER TABLE houses ADD COLUMN listed boolean NOT NULL DEFAULT false, ADD COLUMN terms_revision int NOT NULL DEFAULT 1,
  ADD COLUMN preferences jsonb NOT NULL DEFAULT '{}';
UPDATE houses SET listed=true WHERE state='historique';
ALTER TABLE people ADD COLUMN published boolean NOT NULL DEFAULT false;
ALTER TABLE seats ADD COLUMN agreement int NOT NULL DEFAULT 1;
ALTER TABLE accounts ADD COLUMN resume_digest text;
CREATE TABLE canon_editions (
  slug text NOT NULL, version int NOT NULL, base int NOT NULL, title text NOT NULL, body jsonb NOT NULL,
  state text NOT NULL, author uuid NOT NULL REFERENCES accounts, reviewer uuid REFERENCES accounts,
  updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(slug,version)
);
CREATE UNIQUE INDEX canon_current ON canon_editions(slug) WHERE state='publié';
CREATE TABLE public_support (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL, subject text NOT NULL, message text NOT NULL,
  reply text, created_at timestamptz NOT NULL DEFAULT now()
);
