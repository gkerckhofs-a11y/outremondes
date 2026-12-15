-- Empty until the separate, guarded cutover. No private chart in source control.
CREATE TABLE marches_systems (
  name text PRIMARY KEY, x real NOT NULL CHECK (x BETWEEN 0 AND 1),
  y real NOT NULL CHECK (y BETWEEN 0 AND 1),
  UNIQUE(x,y)
);
CREATE TABLE marches_places (
  world text PRIMARY KEY REFERENCES fiefs,
  origin text NOT NULL, system_name text NOT NULL REFERENCES marches_systems,
  x real NOT NULL CHECK (x BETWEEN 0 AND 1), y real NOT NULL CHECK (y BETWEEN 0 AND 1),
  initial boolean NOT NULL, previous_route text, UNIQUE(system_name,x,y)
);
CREATE TABLE marches_links (
  a text REFERENCES marches_systems, b text REFERENCES marches_systems,
  opened_at timestamptz, registrar uuid REFERENCES accounts,
  PRIMARY KEY (a,b), CHECK (a COLLATE "C" < b COLLATE "C"),
  CHECK (registrar IS NULL OR opened_at IS NOT NULL)
);
-- Even a dependency that needs only the list of systems must respect publication.
CREATE VIEW marches_public_systems AS
 SELECT s.* FROM marches_systems s WHERE EXISTS (
   SELECT FROM marches_places p JOIN fiefs f ON f.id=p.world AND f.system_name=p.system_name
   WHERE p.system_name=s.name AND (
     (p.initial AND atlas_visible_v51(p.world)) OR
     EXISTS (SELECT FROM collective_discoveries_v51 d WHERE d.world=p.world AND
       d.system_name=p.system_name AND d.published_at IS NOT NULL)
   )
 );
