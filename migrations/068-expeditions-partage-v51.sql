CREATE TABLE collective_reward_shares_v51 (
  expedition uuid NOT NULL REFERENCES collective_expeditions_v51(id),
  person uuid NOT NULL REFERENCES people(id),
  points integer NOT NULL CHECK(points BETWEEN 0 AND 15),
  signed_at timestamptz,
  PRIMARY KEY(expedition,person)
);
