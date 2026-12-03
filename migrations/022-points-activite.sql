ALTER TABLE pro_slots ADD COLUMN pa_cost integer CHECK(pa_cost BETWEEN 0 AND 1000);

DROP INDEX pro_one_action;
CREATE UNIQUE INDEX pro_one_action ON pro_slots(cycle,person)
  WHERE pa_cost IS NULL AND state IN ('réservée','effectuée');

CREATE INDEX pro_pa_continuations ON pro_slots(person,ref,cycle)
  WHERE kind='recherche' AND state='effectuée';

CREATE TABLE individual_pa_budgets (
  cycle integer REFERENCES eco_cycles,
  person uuid REFERENCES people,
  dotation integer NOT NULL CHECK(dotation BETWEEN 1 AND 1000),
  granted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY(cycle,person)
);

CREATE TABLE individual_pa_events (
  cycle integer,
  person uuid,
  kind text,
  ref uuid,
  step text CHECK(step IN ('réserver','dépenser','restituer')),
  points integer NOT NULL CHECK(points BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY(cycle,person,kind,ref,step),
  FOREIGN KEY(cycle,person) REFERENCES individual_pa_budgets,
  FOREIGN KEY(cycle,person,kind,ref) REFERENCES pro_slots
);

CREATE UNIQUE INDEX individual_pa_one_settlement ON individual_pa_events(cycle,person,kind,ref)
  WHERE step IN ('dépenser','restituer');

CREATE TRIGGER individual_pa_budget_history BEFORE UPDATE OR DELETE ON individual_pa_budgets
  FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TRIGGER individual_pa_event_history BEFORE UPDATE OR DELETE ON individual_pa_events
  FOR EACH ROW EXECUTE FUNCTION eco_immutable();
