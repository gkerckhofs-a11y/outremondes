CREATE TABLE IF NOT EXISTS frontier_groups (
  id uuid PRIMARY KEY,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  family text NOT NULL CHECK (family IN ('corsaires','pirates','renégats','insurgés','chevaliers déchus')),
  corsair_company uuid UNIQUE REFERENCES corsair_companies,
  profile text NOT NULL DEFAULT '' CHECK (char_length(profile) <= 4000),
  circumstances text NOT NULL DEFAULT '' CHECK (char_length(circumstances) <= 4000),
  history text NOT NULL DEFAULT '' CHECK (char_length(history) <= 4000),
  archived boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (corsair_company IS NULL OR family = 'corsaires')
);

CREATE UNIQUE INDEX IF NOT EXISTS frontier_groups_name ON frontier_groups (lower(btrim(name)));
