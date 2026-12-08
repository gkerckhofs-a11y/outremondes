ALTER TABLE ancestor_proposals ADD COLUMN dossier jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE lineage_trails (
  id uuid NOT NULL,
  version int NOT NULL CHECK (version>0),
  state text NOT NULL CHECK(state IN ('brouillon','relecture','ouverte','archivée')),
  author uuid NOT NULL REFERENCES accounts,
  reviewer uuid REFERENCES accounts,
  title text NOT NULL,
  brief text NOT NULL,
  period text NOT NULL,
  subject uuid REFERENCES people,
  audience uuid NOT NULL REFERENCES people,
  currency text NOT NULL CHECK(currency IN ('PA','I')),
  points int NOT NULL CHECK(points BETWEEN 0 AND 42),
  hours int NOT NULL CHECK(hours BETWEEN 0 AND 168),
  question text NOT NULL,
  outcome text NOT NULL CHECK(outcome IN ('documenté','hypothèse','non concluant','contredit')),
  source text NOT NULL,
  report text NOT NULL,
  stages jsonb NOT NULL CHECK(jsonb_typeof(stages)='array' AND jsonb_array_length(stages) BETWEEN 1 AND 3),
  PRIMARY KEY(id,version)
);
CREATE UNIQUE INDEX lineage_one_open_trail ON lineage_trails(id) WHERE state='ouverte';

CREATE TABLE lineage_orders (
  id uuid PRIMARY KEY,
  revision int NOT NULL DEFAULT 1,
  listing uuid NOT NULL REFERENCES pro_listings,
  client uuid NOT NULL REFERENCES people,
  provider uuid NOT NULL REFERENCES people,
  cycle int NOT NULL REFERENCES eco_cycles,
  payer_choice text NOT NULL CHECK(payer_choice IN ('personnel','maison')),
  question text NOT NULL,
  contract uuid UNIQUE REFERENCES pro_contracts,
  state text NOT NULL DEFAULT 'demandée' CHECK(state IN ('demandée','devis','engagée','contestée','close')),
  price int CHECK(price>=0),
  terms text,
  rights text,
  cancellation text,
  trail uuid,
  trail_version int,
  signed_at timestamptz,
  dispute text,
  resolution text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(client<>provider),
  CHECK((trail IS NULL)=(trail_version IS NULL)),
  FOREIGN KEY(trail,trail_version) REFERENCES lineage_trails(id,version)
);
CREATE INDEX lineage_orders_parties ON lineage_orders(client,provider,cycle);
CREATE TABLE lineage_invitations (
  dossier uuid NOT NULL REFERENCES lineage_orders,
  person uuid NOT NULL REFERENCES people,
  state text NOT NULL CHECK(state IN ('invitée','acceptée','déclinée','révoquée')),
  PRIMARY KEY(dossier,person)
);
CREATE TABLE lineage_contributions (
  id uuid PRIMARY KEY,
  dossier uuid NOT NULL REFERENCES lineage_orders,
  step int NOT NULL CHECK(step BETWEEN 0 AND 2),
  person uuid NOT NULL REFERENCES people,
  note text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(dossier,step)
);
