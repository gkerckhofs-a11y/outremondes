ALTER TABLE collective_funding_v51 ADD COLUMN spent integer NOT NULL DEFAULT 0 CHECK(spent>=0 AND spent<=units);
ALTER TABLE collective_expeditions_v51 ADD COLUMN phase integer NOT NULL DEFAULT 0 CHECK(phase BETWEEN 0 AND 3);
CREATE TABLE collective_missions_v51 (
  expedition uuid PRIMARY KEY REFERENCES collective_expeditions_v51(id),
  world text NOT NULL REFERENCES fiefs(id),
  stages jsonb NOT NULL CHECK(jsonb_array_length(stages)=3),
  registrar uuid NOT NULL REFERENCES accounts(id),
  source text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE collective_contributions_v51 (
  expedition uuid NOT NULL REFERENCES collective_expeditions_v51(id),
  phase integer NOT NULL CHECK(phase BETWEEN 1 AND 3),
  person uuid NOT NULL REFERENCES people(id),
  skill text NOT NULL CHECK(skill IN ('CARTOGRAPHIE','NAVIGATION','ANALYSE','RECHERCHE')),
  PRIMARY KEY(expedition,phase,person)
);
CREATE TABLE collective_log_v51 (
  expedition uuid NOT NULL REFERENCES collective_expeditions_v51(id),
  phase integer NOT NULL CHECK(phase BETWEEN 1 AND 3),
  result text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(expedition,phase)
);
