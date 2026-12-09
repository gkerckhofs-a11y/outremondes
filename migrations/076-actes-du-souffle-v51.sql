ALTER TABLE souffle_polls_v51 ADD COLUMN previous_round uuid UNIQUE REFERENCES souffle_polls_v51(id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE souffle_polls_v51 ADD COLUMN vacancy_source text;
ALTER TABLE souffle_polls_v51 ADD CONSTRAINT souffle_conclave_predecessor_v51
  CHECK(previous_round IS NULL OR (kind='conclave' AND previous_round<>id));

ALTER TABLE souffle_offices_v51 DROP CONSTRAINT souffle_offices_v51_check;
ALTER TABLE souffle_offices_v51 ADD CHECK(
  (tradition='naera' AND role IN ('desservant','évêque','cardinal','grand pontife')) OR
  (tradition='eren' AND role IN ('desservant','guide','délégué')) OR
  (tradition='ilyr' AND role IN ('desservant','maître du seuil','délégué')));
ALTER TABLE souffle_offices_v51 ADD COLUMN election uuid UNIQUE REFERENCES souffle_polls_v51(id) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE souffle_offices_v51 ADD CHECK((role='grand pontife')=(election IS NOT NULL));
CREATE UNIQUE INDEX souffle_one_pontiff_v51 ON souffle_offices_v51(role)
  WHERE state IN ('proposée','active') AND role='grand pontife';

CREATE TABLE souffle_acts_v51 (
  poll uuid PRIMARY KEY REFERENCES souffle_polls_v51(id),
  title text NOT NULL,
  text_version text NOT NULL,
  source text NOT NULL,
  promulgated_by uuid NOT NULL REFERENCES accounts(id),
  promulgated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER souffle_acts_history_v51 BEFORE UPDATE OR DELETE ON souffle_acts_v51
  FOR EACH ROW EXECUTE FUNCTION eco_immutable();
