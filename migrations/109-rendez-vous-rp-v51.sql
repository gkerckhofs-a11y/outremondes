CREATE TABLE rp_adult_attestations_v51 (
  account uuid PRIMARY KEY REFERENCES accounts(id),
  attested_at timestamptz NOT NULL DEFAULT now(),
  version text NOT NULL
);
CREATE TABLE rp_event_editions_v51 (
  event uuid NOT NULL REFERENCES gn_events(event),
  edition integer NOT NULL CHECK (edition>0),
  state text NOT NULL CHECK (state IN ('draft','submitted','changes','rejected','published','superseded','withdrawn')),
  content jsonb NOT NULL,
  image uuid REFERENCES media(id),
  submitted_at timestamptz,
  decided_at timestamptz,
  decided_by uuid REFERENCES accounts(id),
  kit_approved_at timestamptz,
  kit_approved_by uuid REFERENCES accounts(id),
  reason text NOT NULL DEFAULT '',
  PRIMARY KEY(event,edition),
  CHECK ((kit_approved_at IS NULL) = (kit_approved_by IS NULL))
);
CREATE UNIQUE INDEX rp_event_published_v51 ON rp_event_editions_v51(event) WHERE state='published';
CREATE UNIQUE INDEX rp_event_pending_v51 ON rp_event_editions_v51(event) WHERE state IN ('draft','submitted');
CREATE INDEX rp_event_image_v51 ON rp_event_editions_v51(image) WHERE image IS NOT NULL;
CREATE TABLE rp_event_interests_v51 (
  event uuid NOT NULL REFERENCES gn_events(event),
  person uuid NOT NULL REFERENCES people(id),
  PRIMARY KEY(event,person)
);
CREATE TABLE rp_aura_grants_v51 (
  id uuid PRIMARY KEY,
  person uuid NOT NULL REFERENCES people(id),
  agent uuid NOT NULL REFERENCES accounts(id),
  points integer NOT NULL CHECK (points BETWEEN 1 AND 1000000),
  reason text NOT NULL CHECK (reason IN ('fait-armes','service','contribution','autre')),
  justification text NOT NULL,
  reference text NOT NULL,
  reference_key text NOT NULL,
  prepared_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz
);
CREATE UNIQUE INDEX rp_aura_grant_once_v51 ON rp_aura_grants_v51(person,reference_key)
  WHERE confirmed_at IS NOT NULL AND reference_key<>'';
