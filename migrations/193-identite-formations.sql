-- Une seule fiche par commande, même lorsque plusieurs unités sont financées séparément.
CREATE TABLE war_recruitments (
  project uuid PRIMARY KEY REFERENCES eco_projects,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  motto text NOT NULL CHECK (length(motto)<=90),
  story text NOT NULL CHECK (length(story)<=500),
  officer uuid REFERENCES accounts,
  gallery text NOT NULL,
  image uuid REFERENCES media,
  author uuid NOT NULL REFERENCES people,
  signature text NOT NULL,
  formation text UNIQUE REFERENCES war_groups,
  CHECK ((gallery='import')=(image IS NOT NULL))
);

-- Les renforts visent une formation précise, jamais son éventuel remplaçant.
CREATE TABLE war_recruitment_units (
  project uuid PRIMARY KEY REFERENCES eco_projects,
  identity_project uuid REFERENCES war_recruitments,
  target text REFERENCES war_groups,
  CHECK (target IS NULL OR identity_project IS NULL)
);
