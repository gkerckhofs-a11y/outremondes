CREATE TABLE legal_documents_v51 (
  version text NOT NULL,
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  title text NOT NULL,
  body text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(version,fingerprint)
);

CREATE TABLE account_legal_acceptances_v51 (
  account uuid NOT NULL REFERENCES accounts(id),
  version text NOT NULL CHECK (version<>''),
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  method text NOT NULL CHECK (method IN ('inscription','reprise')),
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(account,version,fingerprint),
  FOREIGN KEY(version,fingerprint) REFERENCES legal_documents_v51(version,fingerprint)
);

CREATE TABLE account_age_reviews_v51 (
  account uuid PRIMARY KEY REFERENCES accounts(id),
  reviewed_by uuid NOT NULL REFERENCES accounts(id),
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  restricted boolean NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 1000)
);
