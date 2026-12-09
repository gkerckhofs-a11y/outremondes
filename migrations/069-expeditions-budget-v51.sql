CREATE TABLE collective_funding_v51 (
  id uuid PRIMARY KEY,
  expedition uuid NOT NULL REFERENCES collective_expeditions_v51(id),
  person uuid NOT NULL REFERENCES people(id),
  owner text NOT NULL,
  asset text NOT NULL CHECK(asset IN ('C','V','A','I')),
  units integer NOT NULL CHECK(units>0),
  fief text REFERENCES fiefs(id),
  state text NOT NULL DEFAULT 'réservé' CHECK(state IN ('réservé','libéré','engagé')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK((asset IN ('C','I'))=(fief IS NULL))
);
