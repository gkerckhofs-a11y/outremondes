-- Separate institutional and honorary entries from executable ministerial mandates.
CREATE TABLE imperial_dignities_v541 (
  id uuid PRIMARY KEY,
  person uuid NOT NULL REFERENCES people,
  kind text NOT NULL CHECK(kind IN ('grand-juge','juge','juge-suppleant','mission','distinction')),
  label text NOT NULL CHECK(length(label) BETWEEN 1 AND 100),
  basis text NOT NULL CHECK(length(basis)>0),
  granted_by uuid NOT NULL REFERENCES accounts,
  granted_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  ended_by uuid REFERENCES accounts,
  end_reason text,
  CHECK((ended_at IS NULL)=(ended_by IS NULL) AND (ended_at IS NULL)=(end_reason IS NULL))
);
CREATE UNIQUE INDEX imperial_dignity_single_grand_judge ON imperial_dignities_v541(kind)
 WHERE kind='grand-juge' AND ended_at IS NULL;
CREATE UNIQUE INDEX imperial_dignity_single_judicial_office ON imperial_dignities_v541(person)
 WHERE kind IN ('grand-juge','juge','juge-suppleant') AND ended_at IS NULL;
CREATE UNIQUE INDEX imperial_dignity_unique_label ON imperial_dignities_v541(person,kind,lower(label))
 WHERE ended_at IS NULL;
