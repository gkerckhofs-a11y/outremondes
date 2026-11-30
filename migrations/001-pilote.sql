CREATE TABLE campaign (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  kind text NOT NULL CHECK (kind IN ('test','production')),
  rules text NOT NULL DEFAULT 'V0.4'
);
CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), email text NOT NULL UNIQUE, alias text NOT NULL,
  hash text NOT NULL, verified boolean NOT NULL DEFAULT false, suspended boolean NOT NULL DEFAULT false,
  kind text NOT NULL DEFAULT 'player' CHECK (kind IN ('player','test','npc')),
  terms text NOT NULL, accepted_at timestamptz NOT NULL DEFAULT now(), resume text NOT NULL DEFAULT '/accueil',
  otp_secret text, last_otp bigint, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE sessions (
  digest text PRIMARY KEY, account uuid NOT NULL REFERENCES accounts, elevated boolean NOT NULL DEFAULT false,
  expires timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE tokens (
  digest text PRIMARY KEY, account uuid NOT NULL REFERENCES accounts, purpose text NOT NULL,
  expires timestamptz NOT NULL, used boolean NOT NULL DEFAULT false
);
CREATE TABLE throttle (key text PRIMARY KEY, since timestamptz NOT NULL, hits int NOT NULL);
CREATE TABLE media (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner uuid NOT NULL REFERENCES accounts, bytes bytea NOT NULL);
CREATE TABLE houses (
  id text PRIMARY KEY, name text NOT NULL, motto text NOT NULL DEFAULT '', description text NOT NULL DEFAULT '',
  colors text NOT NULL DEFAULT '', arms text NOT NULL DEFAULT '', image uuid REFERENCES media,
  state text NOT NULL CHECK (state IN ('historique','projet','soumis','correction','refusé','reconnu','abandonné')),
  founder uuid REFERENCES accounts, overlord text REFERENCES houses, open boolean NOT NULL DEFAULT false,
  revision int NOT NULL DEFAULT 1, selected uuid[] NOT NULL DEFAULT '{}', snapshot jsonb NOT NULL DEFAULT '{}',
  reason text NOT NULL DEFAULT '', mode text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX house_names ON houses(lower(name)) WHERE state <> 'abandonné';
CREATE TABLE mandates (
  account uuid NOT NULL REFERENCES accounts, role text NOT NULL, scope text NOT NULL DEFAULT '',
  PRIMARY KEY(account,role,scope)
);
CREATE TABLE seats (
  account uuid PRIMARY KEY REFERENCES accounts, house text NOT NULL REFERENCES houses,
  state text NOT NULL DEFAULT 'préparatoire' CHECK (state IN ('préparatoire','actif')),
  confirmed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account uuid NOT NULL REFERENCES accounts, house text NOT NULL REFERENCES houses,
  state text NOT NULL DEFAULT 'envoyée', message text NOT NULL DEFAULT '', response text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(), expires timestamptz, reminded_at timestamptz
);
CREATE UNIQUE INDEX current_application ON applications(account,house) WHERE state IN ('envoyée','précision','proposée');
CREATE TABLE invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), digest text NOT NULL UNIQUE, house text NOT NULL REFERENCES houses,
  issuer uuid NOT NULL REFERENCES accounts, email text, expires timestamptz NOT NULL,
  used_by uuid REFERENCES accounts, revoked boolean NOT NULL DEFAULT false
);
CREATE TABLE homages (
  house text NOT NULL REFERENCES houses, version int NOT NULL, overlord text NOT NULL REFERENCES houses,
  clauses text NOT NULL, decision text NOT NULL DEFAULT 'proposé', signer uuid REFERENCES accounts,
  reason text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(house,version)
);
CREATE TABLE people (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account uuid UNIQUE REFERENCES accounts, house text REFERENCES houses,
  historical boolean NOT NULL DEFAULT false, state text NOT NULL DEFAULT 'brouillon', revision int NOT NULL DEFAULT 1,
  sheet jsonb NOT NULL DEFAULT '{}', review text NOT NULL DEFAULT '', profession text, skills text[] NOT NULL DEFAULT '{}',
  rules text, active_at timestamptz, CHECK ((account IS NULL) = historical)
);
CREATE TABLE sheet_versions (
  person uuid NOT NULL REFERENCES people, revision int NOT NULL, sheet jsonb NOT NULL, state text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(person,revision)
);
CREATE TABLE family (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), a uuid NOT NULL REFERENCES people, b uuid NOT NULL REFERENCES people,
  kind text NOT NULL CHECK (kind IN ('filiation','adoption','union','fraternité jurée')),
  proposed_by uuid NOT NULL REFERENCES accounts, consent_a boolean NOT NULL DEFAULT false, consent_b boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'proposé', CHECK (a<>b)
);
CREATE UNIQUE INDEX unique_family ON family(kind,a,b) WHERE state IN ('proposé','consenti','reconnu');
CREATE TABLE fiefs (
  id text PRIMARY KEY, name text NOT NULL, system_name text NOT NULL, kind text NOT NULL DEFAULT 'fermé',
  holder text REFERENCES houses, controller text REFERENCES houses, ancestral text UNIQUE REFERENCES houses,
  reserved_for text REFERENCES houses, reserved_until timestamptz,
  CHECK (ancestral IS NULL OR holder IS NOT NULL)
);
CREATE TABLE acts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), house text NOT NULL REFERENCES houses, kind text NOT NULL,
  actor uuid NOT NULL REFERENCES accounts, details jsonb NOT NULL, rules text NOT NULL DEFAULT 'V0.4',
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(house,kind)
);
CREATE TABLE titles (house text PRIMARY KEY REFERENCES houses, person uuid NOT NULL REFERENCES people, act uuid NOT NULL REFERENCES acts);
CREATE TABLE grants (
  kind text NOT NULL, beneficiary text NOT NULL, goods jsonb NOT NULL, source text NOT NULL,
  rules text NOT NULL DEFAULT 'V0.4', issued_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(kind,beneficiary)
);
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account uuid NOT NULL REFERENCES accounts,
  body text NOT NULL, seen boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE events (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor uuid REFERENCES accounts,
  action text NOT NULL, target text NOT NULL, reason text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE support (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), account uuid NOT NULL REFERENCES accounts, subject text NOT NULL,
  message text NOT NULL, reply text, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE works (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), category text NOT NULL, public_version int,
  hidden boolean NOT NULL DEFAULT false
);
CREATE TABLE editions (
  work uuid NOT NULL REFERENCES works, version int NOT NULL, base_version int,
  author uuid NOT NULL REFERENCES accounts, title text NOT NULL, body text NOT NULL, sources text NOT NULL,
  refs text[] NOT NULL DEFAULT '{}', state text NOT NULL DEFAULT 'soumis', reviewer uuid REFERENCES accounts,
  note text NOT NULL DEFAULT '', published_at timestamptz, PRIMARY KEY(work,version)
);
CREATE TABLE editorial_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), work uuid NOT NULL REFERENCES works, version int NOT NULL,
  author uuid NOT NULL REFERENCES accounts, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(work,version) REFERENCES editions
);
CREATE INDEX seat_house ON seats(house);
CREATE INDEX application_house ON applications(house,state);
CREATE INDEX people_house ON people(house,state);
CREATE INDEX notification_account ON notifications(account,created_at);
CREATE INDEX events_target ON events(target,seq);
