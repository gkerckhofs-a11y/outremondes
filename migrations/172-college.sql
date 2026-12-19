ALTER TABLE health_cases ADD COLUMN fee integer NOT NULL DEFAULT 0 CHECK(fee BETWEEN 0 AND 100000),
  ADD COLUMN treated_at timestamptz, ADD COLUMN practitioner text,
  ADD CONSTRAINT accepted_care CHECK(treated_at IS NULL OR (state='clos' AND doctor IS NOT NULL AND practitioner IS NOT NULL));

CREATE TABLE college_surveys(
  world text PRIMARY KEY REFERENCES fiefs,
  climate text NOT NULL,
  grade smallint NOT NULL CHECK(grade BETWEEN 1 AND 6),
  revision integer NOT NULL DEFAULT 1,
  author uuid NOT NULL REFERENCES accounts,
  published_at timestamptz NOT NULL DEFAULT now()
);
