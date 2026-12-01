CREATE TABLE IF NOT EXISTS founding_designs (
  house text PRIMARY KEY REFERENCES houses, composition jsonb, pending_image uuid REFERENCES media,
  lineage text NOT NULL DEFAULT '', branch text NOT NULL DEFAULT '', origins text NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS reception_policies (
  fief text PRIMARY KEY REFERENCES fiefs, viable boolean NOT NULL, official boolean NOT NULL DEFAULT true, reason text NOT NULL
);
CREATE TABLE IF NOT EXISTS reception_passages (
  suzerain text REFERENCES houses, destination text NOT NULL, functional boolean NOT NULL, permitted boolean NOT NULL,
  reason text NOT NULL, PRIMARY KEY(suzerain,destination)
);
CREATE TABLE IF NOT EXISTS reception_draws (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), house text NOT NULL REFERENCES houses, fief text NOT NULL REFERENCES fiefs,
  suzerain text NOT NULL REFERENCES houses, actor uuid NOT NULL REFERENCES accounts, drawn_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL DEFAULT 'réservé' CHECK(state IN ('réservé','investi','invalidé')), reason text NOT NULL DEFAULT '',
  candidates jsonb NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS reception_one_house ON reception_draws(house) WHERE state<>'invalidé';
CREATE UNIQUE INDEX IF NOT EXISTS reception_one_world ON reception_draws(fief) WHERE state<>'invalidé';
CREATE TABLE IF NOT EXISTS world_editions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fief text NOT NULL REFERENCES fiefs, house text NOT NULL REFERENCES houses,
  author uuid NOT NULL REFERENCES accounts, version int NOT NULL, name text NOT NULL, capital text NOT NULL,
  palace text NOT NULL, story text NOT NULL, image uuid REFERENCES media, rights text NOT NULL,
  status text NOT NULL CHECK(status IN ('soumis','publié','refusé','archivé')), reviewer uuid REFERENCES accounts, reason text NOT NULL DEFAULT '',
  UNIQUE(fief,version)
);
CREATE UNIQUE INDEX IF NOT EXISTS world_one_published ON world_editions(fief) WHERE status='publié';
CREATE UNIQUE INDEX IF NOT EXISTS world_one_pending ON world_editions(fief) WHERE status='soumis';
CREATE TABLE IF NOT EXISTS family_cases (
  link uuid PRIMARY KEY REFERENCES family, version int NOT NULL DEFAULT 1, secret boolean NOT NULL DEFAULT false,
  branch text NOT NULL DEFAULT '', house_a text REFERENCES houses, house_b text REFERENCES houses,
  approved_a uuid REFERENCES accounts, approved_b uuid REFERENCES accounts
);
CREATE TABLE IF NOT EXISTS family_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), link uuid REFERENCES family, version int NOT NULL,
  actor uuid REFERENCES accounts, decision text NOT NULL, details jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ancestor_proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), house text NOT NULL REFERENCES houses, author uuid NOT NULL REFERENCES accounts,
  name text NOT NULL, story text NOT NULL, birth integer, death integer, state text NOT NULL DEFAULT 'soumis', person uuid REFERENCES people,
  CHECK (birth IS NULL OR death IS NULL OR death>=birth)
);
CREATE OR REPLACE VIEW public_family_people AS SELECT p.id,p.sheet->>'nom' nom FROM people p JOIN houses h ON h.id=p.house
 WHERE p.published AND h.listed AND p.state IN ('actif','historique') AND h.state IN ('historique','reconnu');

-- Disputed connections keep their identity while the registry examines a new version.
CREATE UNIQUE INDEX IF NOT EXISTS unique_live_family ON family(kind,a,b) WHERE state IN ('proposé','consenti','reconnu','contesté');
ALTER TABLE family DROP CONSTRAINT IF EXISTS provenance_lignage;
ALTER TABLE family ADD CONSTRAINT provenance_lignage CHECK (proposed_by IS NOT NULL OR source<>'');
CREATE TABLE IF NOT EXISTS reception_register (
  fief text PRIMARY KEY REFERENCES fiefs, actor uuid NOT NULL REFERENCES accounts, source text NOT NULL,
  profile text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE VIEW genealogy_delegates AS
 SELECT h.id house,h.founder account FROM houses h WHERE h.state IN ('projet','soumis','correction','refusé') AND h.founder IS NOT NULL
 UNION SELECT t.house,p.account FROM titles t JOIN people p ON p.id=t.person WHERE t.ended_at IS NULL AND p.account IS NOT NULL
 UNION SELECT scope,account FROM mandates WHERE role='héraut';
