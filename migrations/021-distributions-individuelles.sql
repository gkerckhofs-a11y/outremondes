CREATE TABLE individual_distribution_delegations (
  house text NOT NULL REFERENCES houses,
  person uuid NOT NULL REFERENCES people,
  cycle_cap integer NOT NULL CHECK (cycle_cap > 0),
  active boolean NOT NULL DEFAULT true,
  actor uuid NOT NULL REFERENCES accounts,
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (house, person)
);

CREATE TABLE individual_distributions (
  id uuid PRIMARY KEY,
  house text NOT NULL REFERENCES houses,
  cycle integer NOT NULL REFERENCES eco_cycles,
  author uuid NOT NULL REFERENCES accounts,
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  total integer NOT NULL CHECK (total > 0),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  state text NOT NULL DEFAULT 'brouillon' CHECK (state IN ('brouillon', 'versée', 'annulée')),
  executed_by uuid REFERENCES accounts,
  executed_role text CHECK (executed_role IN ('titulaire', 'argentier')),
  executed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  CHECK (
    (state = 'versée' AND executed_by IS NOT NULL AND executed_role IS NOT NULL AND executed_at IS NOT NULL) OR
    (state <> 'versée' AND executed_by IS NULL AND executed_role IS NULL AND executed_at IS NULL)
  )
);
CREATE INDEX individual_distributions_house_cycle ON individual_distributions(house, cycle DESC, updated_at DESC);
CREATE INDEX individual_distributions_delegated ON individual_distributions(house, cycle, executed_by)
  WHERE state = 'versée' AND executed_role = 'argentier';

CREATE TABLE individual_distribution_lines (
  distribution uuid NOT NULL REFERENCES individual_distributions,
  person uuid NOT NULL REFERENCES people,
  amount integer NOT NULL CHECK (amount > 0),
  PRIMARY KEY (distribution, person)
);

CREATE TABLE individual_distribution_templates (
  id uuid PRIMARY KEY,
  house text NOT NULL REFERENCES houses,
  name text NOT NULL CHECK (btrim(name) <> '' AND length(name) <= 80),
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  payments jsonb NOT NULL CHECK (jsonb_typeof(payments) = 'array' AND jsonb_array_length(payments) > 0),
  total integer NOT NULL CHECK (total > 0),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  active boolean NOT NULL DEFAULT true,
  updated_by uuid NOT NULL REFERENCES accounts,
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE UNIQUE INDEX individual_distribution_templates_house_name
  ON individual_distribution_templates (house,lower(name)) WHERE active;
