CREATE TABLE IF NOT EXISTS oracle_ai_preferences (
  account uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
  notice text NOT NULL,
  enabled boolean NOT NULL,
  decided_at timestamptz NOT NULL DEFAULT now()
);
