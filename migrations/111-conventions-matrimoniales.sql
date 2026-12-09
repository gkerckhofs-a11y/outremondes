ALTER TABLE family_cases ADD COLUMN union_year integer
  CHECK (union_year BETWEEN -99999 AND 99999);
ALTER TABLE family_cases ADD COLUMN transmitted_name text
  CHECK (length(btrim(transmitted_name)) BETWEEN 1 AND 100);
ALTER TABLE family_cases ADD COLUMN transmission_reason text
  CHECK (length(btrim(transmission_reason)) BETWEEN 1 AND 800);
ALTER TABLE family_cases ADD CONSTRAINT family_transmission_complete
  CHECK ((transmitted_name IS NULL) = (transmission_reason IS NULL));
