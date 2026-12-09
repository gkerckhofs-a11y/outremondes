CREATE TABLE oracle_previews (
  id uuid PRIMARY KEY,
  person uuid NOT NULL REFERENCES people ON DELETE CASCADE,
  sample text NOT NULL,
  version text NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (now()+interval '15 minutes')
);
CREATE INDEX oracle_previews_expiry ON oracle_previews(expires_at);

CREATE TABLE oracle_verses (
  id uuid PRIMARY KEY,
  person uuid NOT NULL REFERENCES people ON DELETE CASCADE,
  version text NOT NULL,
  title text NOT NULL,
  lines jsonb NOT NULL,
  sources jsonb NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  CHECK (jsonb_typeof(lines)='array' AND jsonb_array_length(lines) BETWEEN 2 AND 5),
  CHECK (jsonb_typeof(sources)='array')
);
CREATE INDEX oracle_verses_owner ON oracle_verses(person,saved_at DESC);
