CREATE TABLE local_covers (
  person uuid REFERENCES people, account uuid NOT NULL REFERENCES accounts,
  cycle integer REFERENCES eco_cycles, alias text NOT NULL, active boolean NOT NULL DEFAULT true,
  PRIMARY KEY(person,cycle)
);
CREATE UNIQUE INDEX local_alias ON local_covers(cycle,lower(alias));
CREATE TABLE local_inns (
  id uuid PRIMARY KEY, world text NOT NULL REFERENCES fiefs, host uuid NOT NULL REFERENCES people,
  title text NOT NULL, description text NOT NULL, password_hash text NOT NULL,
  UNIQUE(world,id)
);
CREATE UNIQUE INDEX local_inn_name ON local_inns(world,lower(title));
CREATE TABLE local_guests (
  inn uuid REFERENCES local_inns, person uuid REFERENCES people, account uuid NOT NULL REFERENCES accounts,
  arrival timestamptz NOT NULL, PRIMARY KEY(inn,person)
);
-- A null inn denotes the world's public room.
CREATE TABLE local_posts (
  id uuid PRIMARY KEY, world text NOT NULL REFERENCES fiefs, inn uuid,
  person uuid NOT NULL REFERENCES people, account uuid NOT NULL REFERENCES accounts,
  signature text NOT NULL, body text NOT NULL CHECK(length(body) BETWEEN 1 AND 1800),
  written timestamptz NOT NULL DEFAULT statement_timestamp(),
  FOREIGN KEY(world,inn) REFERENCES local_inns(world,id)
);
CREATE INDEX local_history ON local_posts(world,inn,written DESC,id DESC);
