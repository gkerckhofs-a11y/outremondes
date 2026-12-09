ALTER TABLE souffle_polls_v51 DROP CONSTRAINT souffle_polls_v51_kind_check;
ALTER TABLE souffle_polls_v51 ADD CONSTRAINT souffle_polls_v51_kind_check
  CHECK(kind IN ('ordinaire','doctrine','conclave','direction','trois-voix','synode'));
ALTER TABLE souffle_polls_v51 ADD COLUMN diocese text;
ALTER TABLE souffle_polls_v51 ADD CHECK(
  (kind='synode' AND tradition='naera' AND length(btrim(coalesce(diocese,''))) BETWEEN 1 AND 120)
  OR (kind<>'synode' AND diocese IS NULL)
);
CREATE INDEX souffle_diocesan_offices_v51 ON souffle_offices_v51(lower(place),holder)
  WHERE state='active' AND tradition='naera' AND role IN ('évêque','desservant');
