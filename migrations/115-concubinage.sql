ALTER TABLE family DROP CONSTRAINT family_kind_check;
ALTER TABLE family ADD CONSTRAINT family_kind_check
  CHECK (kind IN ('filiation','adoption','union','concubinage','fraternité jurée'));
ALTER TABLE family ADD CONSTRAINT canonical_concubinage_pair
  CHECK (kind <> 'concubinage' OR a < b);
