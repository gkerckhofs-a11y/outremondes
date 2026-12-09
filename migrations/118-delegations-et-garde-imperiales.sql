CREATE TABLE imperial_fiscal_delegations (
  id uuid PRIMARY KEY,
  commission uuid NOT NULL REFERENCES imperial_commissions,
  law uuid NOT NULL REFERENCES fiscal_imperial_terms(document),
  registrar uuid NOT NULL REFERENCES imperial_appointments,
  purpose text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  withdrawn_by uuid REFERENCES imperial_appointments,
  CHECK ((withdrawn_at IS NULL) = (withdrawn_by IS NULL))
);
CREATE UNIQUE INDEX imperial_fiscal_active ON imperial_fiscal_delegations(commission,law) WHERE withdrawn_at IS NULL;
CREATE TABLE imperial_fiscal_findings (
  id uuid PRIMARY KEY,
  delegation uuid NOT NULL REFERENCES imperial_fiscal_delegations,
  operation text NOT NULL REFERENCES eco_operations,
  author uuid NOT NULL REFERENCES people,
  note text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

-- Imperial formations awaiting a G1 posting are registered in a real depot.
-- Only formations that belong to a House can occupy the strategic map.
ALTER TABLE war_groups ALTER COLUMN house DROP NOT NULL,
  ADD CONSTRAINT imperial_guard_reserve CHECK (house IS NOT NULL OR (place IS NULL AND orbit IS NULL AND NOT orbital));

CREATE TABLE imperial_guard_authorizations (
  army text NOT NULL REFERENCES war_groups,
  cycle integer NOT NULL REFERENCES eco_cycles,
  law uuid NOT NULL REFERENCES political_texts,
  clause text NOT NULL,
  commander uuid NOT NULL REFERENCES people,
  commander_account uuid NOT NULL REFERENCES accounts,
  credits integer NOT NULL CHECK(credits>0),
  registrar uuid NOT NULL REFERENCES accounts,
  PRIMARY KEY (army,cycle)
);
CREATE TABLE imperial_guard_postings (
  id uuid PRIMARY KEY,
  army text NOT NULL,
  cycle integer NOT NULL,
  commission uuid NOT NULL REFERENCES imperial_commissions,
  marshal uuid NOT NULL REFERENCES imperial_appointments,
  operation text NOT NULL UNIQUE REFERENCES eco_operations,
  purpose text NOT NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  withdrawn_by uuid REFERENCES imperial_appointments,
  FOREIGN KEY(army,cycle) REFERENCES imperial_guard_authorizations,
  UNIQUE(army,cycle),
  CHECK ((withdrawn_at IS NULL) = (withdrawn_by IS NULL))
);
