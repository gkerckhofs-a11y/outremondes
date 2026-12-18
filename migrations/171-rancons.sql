CREATE TABLE ransom_sales (
  journey uuid PRIMARY KEY REFERENCES corsair_incidents,
  closes timestamptz NOT NULL DEFAULT now()+interval '24 hours',
  hard_stop timestamptz NOT NULL DEFAULT now()+interval '24 hours 30 minutes',
  phase text NOT NULL DEFAULT 'enchères' CHECK(phase IN ('enchères','garde','libéré')),
  leader uuid REFERENCES accounts,
  payer text,
  keeper text REFERENCES houses,
  amount integer NOT NULL DEFAULT 0 CHECK(amount>=0),
  revision integer NOT NULL DEFAULT 1,
  released timestamptz,
  CHECK ((leader IS NULL AND payer IS NULL AND amount=0) OR (leader IS NOT NULL AND payer IS NOT NULL AND amount>0)),
  CHECK (phase<>'garde' OR keeper IS NOT NULL),
  CHECK ((phase='libéré')=(released IS NOT NULL))
);
CREATE INDEX ransom_pending ON ransom_sales(closes) WHERE phase<>'libéré';
CREATE TABLE ransom_settings(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), enabled boolean NOT NULL DEFAULT false);

ALTER TABLE corsair_draws ALTER COLUMN commission DROP NOT NULL;
ALTER TABLE eco_freight ADD COLUMN protection smallint CHECK(protection BETWEEN 0 AND 4),
  ADD COLUMN premium integer NOT NULL DEFAULT 0 CHECK(premium BETWEEN 0 AND 2);

ALTER TABLE eco_freight ADD COLUMN raid_seed uuid;
ALTER TABLE corsair_commissions ADD COLUMN scope text NOT NULL DEFAULT 'voyageurs' CHECK(scope IN ('voyageurs','fret','mixte')),
  ADD COLUMN cargo_hits int NOT NULL DEFAULT 0 CHECK(cargo_hits BETWEEN 0 AND 3);

ALTER TABLE house_assistance ADD COLUMN raid_seed uuid,
  ADD COLUMN protection smallint CHECK(protection BETWEEN 0 AND 4),
  ADD COLUMN raid_report text;

-- A zero price means a reciprocal exchange. Null means no outstanding offer.
ALTER TABLE ransom_sales ADD COLUMN terms_price int CHECK(terms_price IS NULL OR (terms_price BETWEEN 0 AND 1000000 AND phase='garde'));
ALTER TABLE corsair_companies ADD COLUMN banner text UNIQUE;
