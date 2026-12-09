INSERT INTO aura_action_policies(code,version,points,enabled) VALUES
  ('mobilisation-offensive','V5.1-essai-1',3,false),
  ('soutien-offensif','V5.1-essai-1',1,false);

ALTER TABLE war_orders ADD COLUMN aura_cost integer CHECK(aura_cost>0),
  ADD COLUMN aura_policy text,
  ADD CONSTRAINT war_orders_aura_terms CHECK ((aura_cost IS NULL) = (aura_policy IS NULL));

CREATE TABLE war_aura_shares_v51 (
  cycle integer NOT NULL,
  army text NOT NULL,
  revision integer NOT NULL CHECK(revision>0),
  person uuid NOT NULL REFERENCES people(id),
  reservation text NOT NULL UNIQUE REFERENCES aura_reservations(reference),
  PRIMARY KEY(cycle,army,revision,person),
  FOREIGN KEY(cycle,army) REFERENCES war_orders(cycle,army)
);
