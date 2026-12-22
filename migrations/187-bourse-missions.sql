-- Une annonce de demande ne publie pas les candidats dans l'annuaire.
CREATE TABLE pro_missions (
  id uuid PRIMARY KEY,
  cycle integer NOT NULL REFERENCES eco_cycles,
  client uuid NOT NULL REFERENCES people,
  skill text NOT NULL,
  title text NOT NULL,
  terms text NOT NULL,
  price integer NOT NULL CHECK (price BETWEEN 1 AND 1000000),
  payer text NOT NULL,
  institution text REFERENCES institution_admins(institution),
  posted_at timestamptz NOT NULL DEFAULT now(),
  withdrawn boolean NOT NULL DEFAULT false,
  UNIQUE (client,cycle,title)
);
CREATE INDEX pro_missions_board ON pro_missions(cycle,skill,posted_at);
CREATE TABLE pro_mission_bids (
  mission uuid NOT NULL REFERENCES pro_missions,
  candidate uuid NOT NULL REFERENCES people,
  note text NOT NULL,
  PRIMARY KEY (mission,candidate)
);
-- La restauration insère les commandes historiques avant les nouvelles tables.
ALTER TABLE pro_contracts ALTER COLUMN listing DROP NOT NULL,
  ADD COLUMN mission uuid UNIQUE REFERENCES pro_missions DEFERRABLE INITIALLY DEFERRED,
  ADD CONSTRAINT pro_contract_origin CHECK ((listing IS NULL) <> (mission IS NULL));
