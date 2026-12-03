CREATE TABLE possession_qr_labels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  possession uuid NOT NULL REFERENCES possessions,
  token text NOT NULL UNIQUE CHECK (token ~ '^[A-Za-z0-9_-]{43}$'),
  consent_owner uuid NOT NULL REFERENCES people,
  consent_revision integer NOT NULL CHECK (consent_revision>0),
  consent_identified boolean NOT NULL,
  scope text NOT NULL CHECK (scope IN ('privé','joueurs','public')),
  profile boolean NOT NULL DEFAULT false,
  designation text NOT NULL DEFAULT '' CHECK (length(designation)<=100),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  revoked_at timestamptz,
  CHECK (NOT profile OR (scope='public' AND consent_identified)),
  CHECK (consent_identified OR designation='')
);
CREATE UNIQUE INDEX possession_qr_one_label ON possession_qr_labels(possession) WHERE revoked_at IS NULL;
CREATE INDEX possession_qr_profile ON possession_qr_labels(consent_owner,possession)
  WHERE profile AND revoked_at IS NULL;
