CREATE TABLE collective_pauses_v51 (
  expedition uuid NOT NULL REFERENCES collective_expeditions_v51(id),
  person uuid NOT NULL REFERENCES people(id),
  active boolean NOT NULL DEFAULT true,
  paused_at timestamptz NOT NULL DEFAULT now(),
  resumed_at timestamptz,
  PRIMARY KEY(expedition,person)
);
