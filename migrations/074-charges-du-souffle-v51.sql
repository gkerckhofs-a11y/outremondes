CREATE TABLE souffle_offices_v51 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tradition text NOT NULL CHECK(tradition IN ('naera','eren','ilyr')),
  role text NOT NULL CHECK(
    (tradition='naera' AND role IN ('desservant','évêque','cardinal')) OR
    (tradition='eren' AND role IN ('desservant','guide','délégué')) OR
    (tradition='ilyr' AND role IN ('desservant','maître du seuil','délégué'))),
  place text NOT NULL CHECK(length(btrim(place)) BETWEEN 1 AND 120),
  holder uuid NOT NULL REFERENCES people(id),
  source text NOT NULL CHECK(length(btrim(source)) BETWEEN 1 AND 400),
  proposed_by uuid NOT NULL REFERENCES accounts(id),
  state text NOT NULL DEFAULT 'proposée' CHECK(state IN ('proposée','active','refusée','terminée')),
  proposed_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  ended_at timestamptz,
  end_reason text
);
CREATE UNIQUE INDEX souffle_office_per_holder_v51 ON souffle_offices_v51(holder,tradition,role,lower(place))
  WHERE state IN ('proposée','active');
CREATE UNIQUE INDEX souffle_office_seat_v51 ON souffle_offices_v51(tradition,role,lower(place))
  WHERE state IN ('proposée','active') AND role<>'desservant';
