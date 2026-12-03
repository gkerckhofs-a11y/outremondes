CREATE TABLE individual_expeditions (
  id uuid PRIMARY KEY,
  person uuid NOT NULL REFERENCES people,
  site uuid NOT NULL,
  site_version integer NOT NULL,
  world text NOT NULL REFERENCES fiefs,
  title text NOT NULL,
  cycle integer NOT NULL REFERENCES eco_cycles,
  pa_cost integer NOT NULL CHECK(pa_cost BETWEEN 0 AND 1000),
  state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','terminée','abandonnée')),
  revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
  step integer NOT NULL DEFAULT 0 CHECK(step BETWEEN 0 AND 2),
  started_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  ended_at timestamptz,
  FOREIGN KEY(site,site_version) REFERENCES exploration_site_versions(site,version),
  UNIQUE(person,site,cycle),
  CHECK((state='terminée')=(step=2)),
  CHECK((state='active')=(ended_at IS NULL))
);

CREATE UNIQUE INDEX one_active_expedition ON individual_expeditions(person) WHERE state='active';
CREATE INDEX expedition_site_cycle ON individual_expeditions(site,cycle);

CREATE TABLE individual_expedition_choices (
  expedition uuid REFERENCES individual_expeditions,
  step integer CHECK(step IN (0,1)),
  revision integer NOT NULL CHECK(revision=step+1),
  choice text NOT NULL CHECK(choice IN ('a','b')),
  label text NOT NULL,
  outcome text NOT NULL,
  item uuid UNIQUE REFERENCES possessions,
  quantity integer CHECK(quantity BETWEEN 1 AND 10),
  acted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY(expedition,step),
  UNIQUE(expedition,revision),
  CHECK((item IS NULL)=(quantity IS NULL)),
  CHECK(item IS NULL OR step=1)
);

CREATE TRIGGER expedition_choice_history BEFORE UPDATE OR DELETE ON individual_expedition_choices
  FOR EACH ROW EXECUTE FUNCTION eco_immutable();

CREATE TABLE individual_expedition_shares (
  expedition uuid REFERENCES individual_expeditions,
  person uuid REFERENCES people,
  granted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  revoked_at timestamptz,
  PRIMARY KEY(expedition,person)
);

CREATE INDEX expedition_shared_carnets ON individual_expedition_shares(person,expedition) WHERE revoked_at IS NULL;
