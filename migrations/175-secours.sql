CREATE TABLE relief_calls(
 id uuid PRIMARY KEY, cycle integer NOT NULL REFERENCES eco_cycles,
 world text NOT NULL REFERENCES fiefs, cure text NOT NULL,
 target integer NOT NULL CHECK(target BETWEEN 1 AND 100),
 issuer uuid NOT NULL REFERENCES accounts, created_at timestamptz NOT NULL DEFAULT now(),
 closed timestamptz
);
CREATE UNIQUE INDEX relief_open ON relief_calls(cycle,world,cure) WHERE closed IS NULL;
ALTER TABLE college_doses ADD COLUMN relief uuid REFERENCES relief_calls;
ALTER TABLE college_doses ADD CONSTRAINT separate_use CHECK(relief IS NULL OR incident IS NULL);
CREATE INDEX relief_supply ON college_doses(relief) WHERE relief IS NOT NULL;
CREATE TABLE relief_deliveries(
 dose uuid PRIMARY KEY REFERENCES college_doses, request uuid NOT NULL REFERENCES relief_calls,
 courier uuid NOT NULL REFERENCES people, doctor uuid NOT NULL REFERENCES people,
 delivered_at timestamptz NOT NULL DEFAULT now(), CHECK(courier<>doctor)
);
