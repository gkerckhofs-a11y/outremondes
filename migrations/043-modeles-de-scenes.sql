CREATE TABLE health_scenarios (
  id uuid, edition integer CHECK(edition>0), label text NOT NULL, symptom text NOT NULL,
  severity text NOT NULL CHECK(severity IN ('légère','marquée','exceptionnelle')), duration integer NOT NULL CHECK(duration BETWEEN 1 AND 48),
  constraint_text text NOT NULL, adjustment text NOT NULL, finding text NOT NULL, remedy text NOT NULL,
  state text NOT NULL DEFAULT 'brouillon' CHECK(state IN ('brouillon','publié','retiré')),
  starts_at timestamptz, author uuid NOT NULL REFERENCES accounts, PRIMARY KEY(id,edition)
);
CREATE TABLE health_case_sources (
  incident uuid PRIMARY KEY REFERENCES health_cases, model uuid NOT NULL, edition integer NOT NULL,
  FOREIGN KEY(model,edition) REFERENCES health_scenarios
);
