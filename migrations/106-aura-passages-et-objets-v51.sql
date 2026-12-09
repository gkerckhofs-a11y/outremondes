INSERT INTO aura_action_policies(code,version,points,enabled) VALUES
  ('premier-passage','V5.1-essai-1',5,false),
  ('premier-objet-remarquable','V5.1-essai-1',2,false);

CREATE TABLE collective_additional_discoveries_v51 (
  expedition uuid NOT NULL REFERENCES collective_missions_v51(expedition),
  kind text NOT NULL CHECK(kind IN ('passage','objet')),
  identity text NOT NULL CHECK(btrim(identity)<>''),
  description text NOT NULL CHECK(btrim(description)<>''),
  endpoint_a text REFERENCES fiefs(id),
  endpoint_b text REFERENCES fiefs(id),
  points integer NOT NULL CHECK(points BETWEEN 1 AND 15),
  policy text NOT NULL CHECK(btrim(policy)<>''),
  proof text,
  recognized_at timestamptz,
  PRIMARY KEY(expedition,kind),
  CHECK((kind='passage' AND endpoint_a IS NOT NULL AND endpoint_b IS NOT NULL AND endpoint_a<>endpoint_b)
    OR (kind='objet' AND endpoint_a IS NULL AND endpoint_b IS NULL)),
  CHECK((recognized_at IS NULL)=(proof IS NULL))
);
CREATE UNIQUE INDEX collective_first_additional_discovery_v51 ON collective_additional_discoveries_v51(kind,identity)
  WHERE recognized_at IS NOT NULL;

CREATE TABLE collective_discovery_resolutions_v51 (
  expedition uuid PRIMARY KEY REFERENCES collective_missions_v51(expedition),
  winning_kind text CHECK(winning_kind IN ('système','monde','passage','objet')),
  points integer NOT NULL CHECK(points BETWEEN 0 AND 15),
  recognized_by uuid NOT NULL REFERENCES accounts(id),
  recognized_at timestamptz NOT NULL DEFAULT now(),
  CHECK((winning_kind IS NULL)=(points=0))
);
