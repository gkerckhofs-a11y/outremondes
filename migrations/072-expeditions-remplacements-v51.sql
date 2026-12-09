CREATE TABLE collective_replacements_v51 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expedition uuid NOT NULL REFERENCES collective_expeditions_v51(id),
  outgoing uuid NOT NULL REFERENCES people(id),
  incoming uuid NOT NULL REFERENCES people(id),
  state text NOT NULL DEFAULT 'proposé' CHECK(state IN ('proposé','annulé','appliqué')),
  report_through integer CHECK(report_through BETWEEN 0 AND 3),
  CHECK(outgoing <> incoming),
  CHECK((state = 'appliqué') = (report_through IS NOT NULL))
);
CREATE UNIQUE INDEX collective_replacement_pending_v51
  ON collective_replacements_v51(expedition) WHERE state='proposé';

CREATE TABLE collective_replacement_shares_v51 (
  replacement uuid NOT NULL REFERENCES collective_replacements_v51(id),
  person uuid NOT NULL REFERENCES people(id),
  points integer NOT NULL CHECK(points BETWEEN 0 AND 15),
  signed_at timestamptz,
  PRIMARY KEY(replacement,person)
);
