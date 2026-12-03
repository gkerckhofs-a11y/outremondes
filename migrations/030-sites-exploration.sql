CREATE TABLE exploration_sites (
  id uuid PRIMARY KEY,
  fief text NOT NULL REFERENCES fiefs(id),
  created_by uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  retired_at timestamptz
);

CREATE INDEX exploration_sites_by_fief ON exploration_sites(fief,id);

CREATE TABLE exploration_site_versions (
  site uuid REFERENCES exploration_sites(id),
  version integer CHECK(version > 0),
  revision integer NOT NULL DEFAULT 1 CHECK(revision > 0),
  title text NOT NULL CHECK(btrim(title) <> ''),
  description text NOT NULL CHECK(btrim(description) <> ''),
  visibility text NOT NULL CHECK(visibility IN ('public','private')),
  protected boolean NOT NULL,
  capacity integer NOT NULL CHECK(capacity BETWEEN 1 AND 40),
  steps jsonb NOT NULL CHECK(jsonb_typeof(steps)='array' AND jsonb_array_length(steps)=2),
  published_at timestamptz,
  PRIMARY KEY(site,version)
);

CREATE UNIQUE INDEX one_exploration_site_draft ON exploration_site_versions(site) WHERE published_at IS NULL;
CREATE TRIGGER exploration_site_published_history BEFORE UPDATE OR DELETE ON exploration_site_versions
  FOR EACH ROW WHEN(OLD.published_at IS NOT NULL) EXECUTE FUNCTION eco_immutable();

CREATE TABLE exploration_site_access (
  site uuid REFERENCES exploration_sites(id),
  person uuid REFERENCES people(id),
  kind text CHECK(kind IN ('knowledge','permit')),
  granted_by uuid NOT NULL REFERENCES accounts(id),
  issuer_house text REFERENCES houses(id),
  granted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  revoked_at timestamptz,
  PRIMARY KEY(site,person,kind),
  CHECK((kind='permit')=(issuer_house IS NOT NULL))
);

CREATE INDEX exploration_access_for_person ON exploration_site_access(person,site) WHERE revoked_at IS NULL;
