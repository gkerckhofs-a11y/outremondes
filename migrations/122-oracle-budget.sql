CREATE TABLE oracle_budget_policies (
  version integer PRIMARY KEY CHECK (version>0),
  mode text NOT NULL CHECK (mode IN ('désactivée','recette','suspendue')),
  budget_cents integer NOT NULL CHECK (budget_cents BETWEEN 0 AND 1000),
  margin integer NOT NULL CHECK (margin BETWEEN 10 AND 90),
  daily_limit integer NOT NULL CHECK (daily_limit BETWEEN 1 AND 100),
  monthly_limit integer NOT NULL CHECK (monthly_limit BETWEEN daily_limit AND 1000),
  concurrency integer NOT NULL CHECK (concurrency BETWEEN 1 AND 20),
  changed_by uuid REFERENCES accounts,
  changed_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL
);
CREATE TABLE oracle_generation_ledger (
  id uuid PRIMARY KEY,
  account uuid NOT NULL REFERENCES accounts,
  policy integer NOT NULL REFERENCES oracle_budget_policies,
  provider text NOT NULL CHECK (provider='simulation'),
  scenario text NOT NULL CHECK (scenario IN ('réussite','attente','panne','dépassement','échec-facturé')),
  day date NOT NULL,
  month date NOT NULL CHECK (month=date_trunc('month',day::timestamp)::date),
  reserved integer NOT NULL CHECK (reserved>0),
  input_rate integer NOT NULL CHECK (input_rate>0),
  output_rate integer NOT NULL CHECK (output_rate>0),
  input_limit integer NOT NULL CHECK (input_limit>0),
  output_limit integer NOT NULL CHECK (output_limit>0),
  actual integer CHECK (actual>=0),
  input_tokens integer CHECK (input_tokens>=0),
  output_tokens integer CHECK (output_tokens>=0),
  state text NOT NULL CHECK (state IN ('réservée','incertaine','réglée','annulée','anomalie','échec-facturé')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  settlement_note text,
  CHECK ((actual IS NULL) = (state IN ('réservée','incertaine'))),
  CHECK ((actual IS NULL) = (settled_at IS NULL)),
  CHECK ((actual IS NULL) = (input_tokens IS NULL)),
  CHECK ((actual IS NULL) = (output_tokens IS NULL))
);
CREATE INDEX oracle_generation_month ON oracle_generation_ledger(month);
CREATE INDEX oracle_generation_account_month_day ON oracle_generation_ledger(account,month,day);
CREATE UNIQUE INDEX oracle_generation_account_pending ON oracle_generation_ledger(account) WHERE state IN ('réservée','incertaine');
