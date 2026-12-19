CREATE TABLE college_stock(
 cure text PRIMARY KEY, stock int NOT NULL CHECK(stock BETWEEN 0 AND 100000),
 price int NOT NULL CHECK(price BETWEEN 1 AND 100000),revision int NOT NULL DEFAULT 1
);
CREATE TABLE college_doses(
 id uuid PRIMARY KEY, owner uuid NOT NULL REFERENCES people, cure text NOT NULL,
 source_item uuid REFERENCES possessions, paid int NOT NULL CHECK(paid>=0),
 created_at timestamptz NOT NULL DEFAULT now(),
 incident uuid UNIQUE REFERENCES health_cases, used_at timestamptz,
 CHECK(used_at IS NULL OR incident IS NOT NULL)
);
CREATE INDEX college_bag ON college_doses(owner) WHERE used_at IS NULL;
CREATE TABLE college_reports(
 id uuid PRIMARY KEY,world text NOT NULL REFERENCES fiefs,doctor uuid NOT NULL REFERENCES people,
 climate text NOT NULL,grade smallint NOT NULL CHECK(grade BETWEEN 1 AND 6),notes text NOT NULL,
 state text NOT NULL DEFAULT 'déposé' CHECK(state IN ('déposé','retenu','classé')),
 rewarded boolean NOT NULL DEFAULT false,created_at timestamptz DEFAULT now()
);
CREATE UNIQUE INDEX one_report ON college_reports(world,doctor) WHERE state='déposé';
CREATE UNIQUE INDEX one_award ON college_reports(world) WHERE state='retenu';
CREATE TABLE college_oaths(person uuid PRIMARY KEY REFERENCES people, sworn_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE college_votes(cycle integer REFERENCES eco_cycles,voter uuid REFERENCES people,candidate uuid REFERENCES people,PRIMARY KEY(cycle,voter));
CREATE TABLE college_chairs(cycle integer PRIMARY KEY REFERENCES eco_cycles,person uuid NOT NULL REFERENCES people,confirmed_by uuid NOT NULL REFERENCES accounts);
