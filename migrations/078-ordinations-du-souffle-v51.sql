CREATE TABLE souffle_ordinations_v51 (
  id uuid PRIMARY KEY,
  candidate uuid NOT NULL REFERENCES people(id),
  examiner uuid NOT NULL REFERENCES souffle_offices_v51(id),
  lesson uuid NOT NULL REFERENCES pro_lessons(id),
  first_work text NOT NULL REFERENCES pro_evidence(id),
  second_work text NOT NULL REFERENCES pro_evidence(id),
  place text NOT NULL,
  state text NOT NULL DEFAULT 'déposée' CHECK(state IN ('déposée','ordonnée','refusée','retirée')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decision text,
  ordination uuid UNIQUE REFERENCES souffle_offices_v51(id),
  CHECK(first_work<>second_work),
  CHECK((state='ordonnée')=(ordination IS NOT NULL))
);
CREATE UNIQUE INDEX souffle_one_pending_ordination_v51 ON souffle_ordinations_v51(candidate) WHERE state='déposée';
