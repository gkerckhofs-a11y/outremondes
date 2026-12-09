CREATE TABLE dynasty_name_consents_612 (
  correction text NOT NULL,
  fingerprint text NOT NULL,
  account uuid NOT NULL REFERENCES accounts,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(correction,fingerprint,account)
);
CREATE TABLE dynasty_name_corrections_612 (
  correction text PRIMARY KEY,
  fingerprint text NOT NULL,
  person uuid NOT NULL REFERENCES people,
  marriage uuid NOT NULL REFERENCES family,
  decided_by uuid NOT NULL REFERENCES accounts,
  previous_name text NOT NULL,
  new_name text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
