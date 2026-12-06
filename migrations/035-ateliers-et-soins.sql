ALTER TABLE individual_module_settings DROP CONSTRAINT individual_module_settings_module_check,
  ADD CHECK(module IN ('distribution','pa','lettres','possessions','voyages','exploration','fiscalité','cohortes','renseignement','gloire','orbite','ateliers','santé'));
ALTER TABLE individual_cycle_modules DROP CONSTRAINT individual_cycle_modules_module_check,
  ADD CHECK(module IN ('distribution','pa','lettres','possessions','voyages','exploration','fiscalité','cohortes','renseignement','gloire','orbite','ateliers','santé'));
CREATE TABLE craft_recipes (
  id uuid, edition integer CHECK(edition>0), name text NOT NULL,
  discipline text NOT NULL CHECK(discipline IN ('artisanat','alchimie','arts')), public boolean NOT NULL,
  result uuid NOT NULL, result_version integer NOT NULL,
  facility text CHECK(facility IN ('atelier','laboratoire','salon')), author uuid NOT NULL REFERENCES accounts,
  PRIMARY KEY(id,edition), FOREIGN KEY(result,result_version) REFERENCES possession_model_versions
);
CREATE TABLE craft_ingredients (
  recipe uuid, edition integer, model uuid, model_version integer, units integer NOT NULL CHECK(units BETWEEN 1 AND 100),
  PRIMARY KEY(recipe,edition,model,model_version), FOREIGN KEY(recipe,edition) REFERENCES craft_recipes,
  FOREIGN KEY(model,model_version) REFERENCES possession_model_versions
);
CREATE TABLE craft_knowledge (
  person uuid REFERENCES people, recipe uuid, edition integer, source text NOT NULL, mentor uuid REFERENCES accounts,
  PRIMARY KEY(person,recipe,edition), FOREIGN KEY(recipe,edition) REFERENCES craft_recipes
);
CREATE TABLE craft_apothecaries (
  person uuid PRIMARY KEY REFERENCES people, source text NOT NULL, registrar uuid NOT NULL REFERENCES accounts
);
CREATE TABLE craft_orders (
  id uuid PRIMARY KEY, cycle integer NOT NULL REFERENCES eco_cycles, person uuid NOT NULL REFERENCES people,
  recipe uuid, edition integer, facility uuid REFERENCES pro_facilities, result uuid REFERENCES possessions,
  state text NOT NULL CHECK(state IN ('préparé','achevé','annulé')), FOREIGN KEY(recipe,edition) REFERENCES craft_recipes
);
CREATE TABLE craft_inputs (
  job uuid REFERENCES craft_orders, item uuid REFERENCES possessions, units integer NOT NULL CHECK(units>0),
  PRIMARY KEY(job,item), FOREIGN KEY(job,item) REFERENCES possession_reservations(ref,item)
);
ALTER TABLE possession_movements DROP CONSTRAINT possession_movements_kind_check,
  ADD CHECK(kind IN ('mint','reserve','release','transfer','identified','discard','consume'));
CREATE TABLE health_cases (
  id uuid PRIMARY KEY, person uuid NOT NULL REFERENCES people, state text NOT NULL CHECK(state IN ('proposé','actif','clos')),
  symptom text NOT NULL, finding text NOT NULL, until_at timestamptz NOT NULL,
  registrar uuid NOT NULL REFERENCES accounts, doctor uuid REFERENCES people, note text NOT NULL DEFAULT '',
  examined boolean NOT NULL DEFAULT false, treatment text NOT NULL DEFAULT '', revision integer NOT NULL DEFAULT 1
);
