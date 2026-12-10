CREATE TABLE IF NOT EXISTS character_journal (
  id uuid PRIMARY KEY,
  person uuid NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 3500),
  rp_date text CHECK (char_length(btrim(rp_date)) BETWEEN 1 AND 60),
  act_key text CHECK (char_length(act_key) BETWEEN 1 AND 88),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS character_journal_person_order
  ON character_journal (person, created_at DESC, id DESC);
