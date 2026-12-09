CREATE TABLE frontier_defences_v51 (
  world text NOT NULL REFERENCES fiefs(id),
  revision integer NOT NULL CHECK(revision>0),
  strength smallint NOT NULL CHECK(strength BETWEEN 1 AND 3),
  source text NOT NULL CHECK(length(btrim(source))>0),
  registrar uuid NOT NULL REFERENCES accounts(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(world,revision)
);
