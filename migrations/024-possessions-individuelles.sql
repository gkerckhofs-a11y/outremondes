CREATE TABLE possession_models (
  id uuid PRIMARY KEY,
  created_by uuid NOT NULL REFERENCES accounts,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE possession_model_versions (
  model uuid REFERENCES possession_models,
  version integer CHECK(version>0),
  revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
  name text NOT NULL CHECK(btrim(name)<>''),
  category text NOT NULL CHECK(category IN ('composant-biologique','composant-mineral','preparation','equipement','prestige','oeuvre','relique','document','carte','manuscrit','inconnu')),
  description text NOT NULL,
  rarity text NOT NULL,
  stackable boolean NOT NULL,
  legal_status text NOT NULL CHECK(legal_status IN ('licite','restreint','interdit')),
  transferable boolean NOT NULL,
  illustration text,
  effects text NOT NULL DEFAULT '',
  work uuid,
  edition_version integer,
  published_at timestamptz,
  PRIMARY KEY(model,version),
  UNIQUE(model,version,stackable),
  FOREIGN KEY(work,edition_version) REFERENCES editions(work,version) MATCH FULL
);

CREATE UNIQUE INDEX possession_one_draft ON possession_model_versions(model) WHERE published_at IS NULL;
CREATE TRIGGER possession_published_version_history BEFORE UPDATE OR DELETE ON possession_model_versions
  FOR EACH ROW WHEN(OLD.published_at IS NOT NULL) EXECUTE FUNCTION eco_immutable();

CREATE TABLE possessions (
  id uuid PRIMARY KEY,
  model uuid NOT NULL,
  model_version integer NOT NULL,
  stackable boolean NOT NULL,
  owner uuid NOT NULL REFERENCES people,
  quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 1000000),
  status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','consumed','destroyed')),
  identified boolean NOT NULL,
  ownership_revision integer NOT NULL DEFAULT 1 CHECK(ownership_revision>0),
  condition text NOT NULL,
  provenance text NOT NULL,
  creator uuid REFERENCES people,
  parent_item uuid REFERENCES possessions,
  estimate integer CHECK(estimate>=0),
  estimate_source text,
  estimate_date timestamptz,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  CHECK(stackable OR quantity=1),
  CHECK(num_nonnulls(estimate,estimate_source,estimate_date) IN (0,3)),
  FOREIGN KEY(model,model_version,stackable) REFERENCES possession_model_versions(model,version,stackable)
);

CREATE INDEX possessions_owner ON possessions(owner,status,id);

CREATE TABLE possession_reservations (
  ref uuid,
  item uuid REFERENCES possessions,
  owner uuid NOT NULL REFERENCES people,
  quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 1000000),
  state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','released','transferred')),
  received_item uuid REFERENCES possessions,
  recipient uuid REFERENCES people,
  settled_price integer CHECK(settled_price>=0),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  settled_at timestamptz,
  PRIMARY KEY(ref,item),
  CHECK((state='transferred')=(received_item IS NOT NULL)),
  CHECK((state='transferred')=(recipient IS NOT NULL)),
  CHECK((state='active')=(settled_at IS NULL)),
  CHECK(settled_price IS NULL OR state='transferred')
);

CREATE INDEX possession_active_holds ON possession_reservations(item) WHERE state='active';

CREATE TABLE possession_movements (
  ref uuid,
  item uuid REFERENCES possessions,
  kind text CHECK(kind IN ('mint','reserve','release','transfer','identified','discard')),
  received_item uuid REFERENCES possessions,
  from_owner uuid REFERENCES people,
  to_owner uuid REFERENCES people,
  quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 1000000),
  price integer CHECK(price>=0),
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY(ref,item,kind)
);

CREATE INDEX possession_movement_history ON possession_movements(item,created_at);
CREATE INDEX possession_received_history ON possession_movements(received_item,created_at);
CREATE TRIGGER possession_movement_immutable BEFORE UPDATE OR DELETE ON possession_movements
  FOR EACH ROW EXECUTE FUNCTION eco_immutable();
