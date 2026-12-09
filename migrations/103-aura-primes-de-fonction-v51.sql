INSERT INTO aura_action_policies(code,version,points,enabled) VALUES
  ('fonction-officielle','V5.1-essai-1',1,false),
  ('direction-officielle','V5.1-essai-1',2,false);

CREATE TABLE official_duty_facts_v51 (
  cycle integer NOT NULL REFERENCES eco_cycles,
  person uuid NOT NULL REFERENCES people,
  action text NOT NULL CHECK(btrim(action)<>''),
  reference text NOT NULL CHECK(btrim(reference)<>''),
  points integer NOT NULL CHECK(points BETWEEN 1 AND 2),
  policy text NOT NULL CHECK(btrim(policy)<>''),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(cycle,person,action,reference)
);
