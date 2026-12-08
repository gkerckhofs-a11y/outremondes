ALTER TABLE souffle_polls_v51 DROP CONSTRAINT souffle_polls_v51_kind_check;
ALTER TABLE souffle_polls_v51 ADD CHECK(kind IN ('ordinaire','doctrine','conclave','direction','trois-voix'));
ALTER TABLE souffle_polls_v51 ADD CHECK(kind<>'direction' OR tradition IN ('eren','ilyr'));
ALTER TABLE souffle_polls_v51 DROP CONSTRAINT souffle_conclave_predecessor_v51;
ALTER TABLE souffle_polls_v51 ADD CHECK(previous_round IS NULL OR (kind IN ('conclave','direction') AND previous_round<>id));
CREATE UNIQUE INDEX souffle_one_direction_round_v51 ON souffle_polls_v51(tradition)
  WHERE kind='direction' AND closed_at IS NULL;

ALTER TABLE souffle_offices_v51 DROP CONSTRAINT souffle_offices_v51_check;
ALTER TABLE souffle_offices_v51 DROP CONSTRAINT souffle_offices_v51_check1;
ALTER TABLE souffle_offices_v51 ADD CHECK(
  (tradition='naera' AND role IN ('desservant','évêque','cardinal','doyen','grand pontife')) OR
  (tradition='eren' AND role IN ('desservant','guide','délégué','premier guide')) OR
  (tradition='ilyr' AND role IN ('desservant','maître du seuil','délégué','premier maître')));
ALTER TABLE souffle_offices_v51 ADD CHECK((role IN ('grand pontife','premier guide','premier maître'))=(election IS NOT NULL));
ALTER TABLE souffle_offices_v51 ADD COLUMN term_until_cycle integer CHECK(term_until_cycle>0);
ALTER TABLE souffle_offices_v51 ADD CHECK(term_until_cycle IS NULL OR role IN ('premier guide','premier maître'));
CREATE UNIQUE INDEX souffle_one_direction_office_v51 ON souffle_offices_v51(role)
  WHERE state IN ('proposée','active') AND role IN ('doyen','premier guide','premier maître');
