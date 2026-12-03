CREATE TABLE individual_credit_letters (
  id uuid PRIMARY KEY,
  issuer uuid NOT NULL REFERENCES people,
  beneficiary uuid NOT NULL REFERENCES people,
  verifier uuid NOT NULL REFERENCES people,
  operation_reference text NOT NULL,
  operation_key text NOT NULL,
  operation_amount integer NOT NULL CHECK (operation_amount > 0),
  terms text NOT NULL,
  valid_until timestamptz NOT NULL,
  proposed_cycle integer NOT NULL REFERENCES eco_cycles,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  state text NOT NULL DEFAULT 'proposée' CHECK (state IN ('proposée', 'émise', 'révoquée', 'expirée')),
  token text UNIQUE CHECK (token ~ '^[A-Za-z0-9_-]{43}$'),
  issued_at timestamptz,
  issued_cycle integer REFERENCES eco_cycles,
  covers boolean,
  CHECK (verifier <> issuer AND verifier <> beneficiary),
  CHECK ((token IS NULL) = (issued_at IS NULL) AND (token IS NULL) = (issued_cycle IS NULL)
     AND (token IS NULL) = (covers IS NULL)),
  CHECK (state <> 'émise' OR token IS NOT NULL),
  CHECK (state <> 'proposée' OR token IS NULL),
  UNIQUE (beneficiary, verifier, operation_key)
);
CREATE INDEX individual_credit_issuer ON individual_credit_letters(issuer, created_at DESC);
CREATE INDEX individual_credit_beneficiary ON individual_credit_letters(beneficiary, created_at DESC);
CREATE INDEX individual_credit_expiry ON individual_credit_letters(valid_until)
  WHERE state IN ('proposée', 'émise');

CREATE TABLE individual_credit_funders (
  letter uuid REFERENCES individual_credit_letters NOT NULL,
  person uuid REFERENCES people NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  consented_at timestamptz,
  PRIMARY KEY (letter,person)
);
CREATE INDEX individual_credit_funders_person ON individual_credit_funders(person,letter);
