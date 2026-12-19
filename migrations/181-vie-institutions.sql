CREATE TABLE institution_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 institution text NOT NULL REFERENCES institution_admins(institution),
 person uuid NOT NULL REFERENCES people,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 1200),
 created_at timestamptz NOT NULL DEFAULT now(),
 outcome text CHECK(outcome IN ('admise','refusée','retirée')),
 ended_at timestamptz,
 CHECK((outcome IS NULL)=(ended_at IS NULL))
);
CREATE UNIQUE INDEX institution_pending ON institution_requests(institution,person) WHERE outcome IS NULL;
CREATE TABLE institution_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 institution text NOT NULL REFERENCES institution_admins(institution),
 kind text NOT NULL CHECK(kind IN ('Décision','Publication','Nomination','Fin de mandat')),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 140),
 body text NOT NULL DEFAULT '' CHECK(length(body)<=5000),
 subject uuid REFERENCES people,
 created_at timestamptz NOT NULL DEFAULT now(),
 withdrawn_at timestamptz
);
CREATE INDEX institution_history ON institution_records(institution,created_at DESC);
