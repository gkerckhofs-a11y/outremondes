ALTER TABLE political_texts DROP CONSTRAINT political_texts_kind_check, DROP CONSTRAINT political_texts_check;
ALTER TABLE political_texts
  ADD CHECK (kind IN ('loi','alliance','serment','nomination')),
  ADD CHECK ((kind IN ('loi','nomination') AND first_house IS NULL AND second_house IS NULL)
    OR (kind='alliance' AND first_house IS NOT NULL AND second_house IS NOT NULL AND first_house<>second_house)
    OR (kind='serment' AND first_house IS NOT NULL AND (second_house IS NOT NULL OR oath_action='rompre')
       AND first_house IS DISTINCT FROM second_house AND (sponsor_house=first_house OR sponsor_house=second_house)));

CREATE TABLE imperial_appointments (
  document uuid PRIMARY KEY REFERENCES political_texts,
  office text NOT NULL CHECK (office IN ('chancelier','argentier','marechal','heraut','passages')),
  nominee uuid NOT NULL REFERENCES people,
  nominee_account uuid NOT NULL REFERENCES accounts,
  sovereign uuid NOT NULL REFERENCES people,
  state text NOT NULL DEFAULT 'proposée' CHECK (state IN ('proposée','acceptée','en fonction','terminée','refusée','rejetée','retirée')),
  accepted_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  end_reason text,
  CHECK (state NOT IN ('acceptée','en fonction','terminée') OR accepted_at IS NOT NULL),
  CHECK (state NOT IN ('en fonction','terminée') OR started_at IS NOT NULL),
  CHECK ((state IN ('terminée','refusée','rejetée','retirée')) = (ended_at IS NOT NULL))
);
CREATE UNIQUE INDEX imperial_appointment_open ON imperial_appointments(office)
  WHERE state IN ('proposée','acceptée','en fonction');
