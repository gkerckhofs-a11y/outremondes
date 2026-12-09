ALTER TABLE eco_moves DROP CONSTRAINT eco_moves_check3;
ALTER TABLE eco_moves ADD CONSTRAINT eco_moves_account_endpoints_check CHECK(
  debit ~ '^(source|maison|personne|guilde|imperium|souffle|séquestre|transit):.+'
  AND credit ~ '^(puits|maison|personne|guilde|imperium|souffle|séquestre|transit):.+'
);

CREATE TABLE souffle_treasuries_v51 (
  id uuid PRIMARY KEY,
  diocese text NOT NULL CHECK(length(btrim(diocese)) BETWEEN 1 AND 120),
  registered_by uuid NOT NULL REFERENCES accounts(id),
  opened_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX souffle_one_treasury_per_diocese_v51 ON souffle_treasuries_v51(lower(diocese));

CREATE TABLE souffle_budget_orders_v51 (
  poll uuid PRIMARY KEY REFERENCES souffle_polls_v51(id),
  treasury uuid NOT NULL REFERENCES souffle_treasuries_v51(id),
  recipient uuid NOT NULL REFERENCES people(id),
  asset text NOT NULL CHECK(asset IN ('C','V','A','N')),
  units integer NOT NULL CHECK(units BETWEEN 1 AND 1000000),
  depot text REFERENCES fiefs(id),
  executed_operation text UNIQUE REFERENCES eco_operations(id),
  CHECK((asset='C')=(depot IS NULL))
);
