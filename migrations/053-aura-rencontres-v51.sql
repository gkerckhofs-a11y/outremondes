-- QR de résonance, distinct des supports et des objets. Configuration absente = indisponible.
CREATE TABLE aura_meeting_rules (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  reward integer NOT NULL CHECK(reward BETWEEN 1 AND 100),
  minimum integer NOT NULL CHECK(minimum BETWEEN 2 AND 100),
  maximum_per_cycle integer NOT NULL CHECK(maximum_per_cycle BETWEEN 1 AND 10),
  version text NOT NULL CHECK(version<>''),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE aura_meeting_seals (
  event uuid PRIMARY KEY REFERENCES gn_events(event),
  token text NOT NULL UNIQUE CHECK(length(token)>=24),
  revoked boolean NOT NULL DEFAULT false,
  issued_revision integer NOT NULL CHECK(issued_revision>0),
  reward integer NOT NULL CHECK(reward>0),
  minimum integer NOT NULL CHECK(minimum>=2),
  maximum_per_cycle integer NOT NULL CHECK(maximum_per_cycle>0),
  rule_version text NOT NULL,
  issued_by uuid NOT NULL REFERENCES accounts(id),
  issued_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE TABLE aura_meeting_claims (
  event uuid NOT NULL REFERENCES gn_events(event),
  person uuid NOT NULL REFERENCES people(id),
  revision integer NOT NULL CHECK(revision>0),
  cycle integer NOT NULL REFERENCES eco_cycles(number),
  state text NOT NULL CHECK(state IN ('provisional','rewarded','capped')) DEFAULT 'provisional',
  claimed_at timestamptz NOT NULL DEFAULT now(),
  rewarded_at timestamptz,
  rule_version text NOT NULL,
  PRIMARY KEY(event,person,revision)
);
CREATE UNIQUE INDEX aura_meeting_once_per_event ON aura_meeting_claims(event,person) WHERE state='rewarded';
CREATE INDEX aura_meeting_claim_cycle ON aura_meeting_claims(person,cycle,state);
