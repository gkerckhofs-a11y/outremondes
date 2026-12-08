INSERT INTO aura_action_policies(code,version,points,enabled) VALUES
  ('realisation-majeure','V5.1-essai-1',3,false),
  ('realisation-exceptionnelle','V5.1-essai-1',8,false);

CREATE TABLE major_achievement_facts_v51 (
  kind text NOT NULL CHECK(kind IN ('œuvre','recherche')),
  realization uuid NOT NULL,
  result uuid NOT NULL,
  person uuid NOT NULL REFERENCES people,
  cycle integer NOT NULL REFERENCES eco_cycles,
  rates jsonb NOT NULL,
  PRIMARY KEY(kind,realization)
);

CREATE TABLE major_achievement_awards_v51 (
  kind text NOT NULL,
  realization uuid NOT NULL,
  category text NOT NULL CHECK(category IN ('majeure','exceptionnelle')),
  points integer NOT NULL CHECK(points>0),
  policy text NOT NULL CHECK(btrim(policy)<>''),
  reason text NOT NULL CHECK(btrim(reason)<>''),
  evidence text NOT NULL,
  registrar uuid NOT NULL REFERENCES accounts,
  PRIMARY KEY(kind,realization),
  FOREIGN KEY(kind,realization) REFERENCES major_achievement_facts_v51,
  CHECK(category<>'exceptionnelle' OR btrim(evidence)<>'')
);
