-- Confidential content is imported by the Régie; the migration contains no lore.
CREATE TABLE six_seal_editions (
  digest text PRIMARY KEY CHECK(digest ~ '^[0-9a-f]{64}$'),
  edition text NOT NULL CHECK(length(edition) BETWEEN 1 AND 40),
  imported_at timestamptz NOT NULL DEFAULT now(),
  imported_by uuid NOT NULL REFERENCES accounts
);
CREATE TABLE six_seal_documents (
  edition text NOT NULL REFERENCES six_seal_editions,
  doc_key text NOT NULL,
  audience text NOT NULL CHECK(audience IN ('maison','interprète','régie')),
  house text REFERENCES houses,
  canonical_ref text,
  expected_name text,
  title text NOT NULL CHECK(length(title) BETWEEN 1 AND 200),
  body text NOT NULL CHECK(length(body) BETWEEN 1 AND 24000),
  candidate uuid REFERENCES dynasty_roles,
  person uuid REFERENCES people,
  released boolean NOT NULL DEFAULT false,
  released_at timestamptz,
  released_by uuid REFERENCES accounts,
  PRIMARY KEY(edition,doc_key),
  CHECK(
    (audience='maison' AND house IS NOT NULL AND doc_key='maison:'||house AND canonical_ref IS NULL AND expected_name IS NULL AND person IS NULL AND candidate IS NULL)
    OR
    (canonical_ref IS NOT NULL AND canonical_ref ~ '^(AE|VA|VL|SE|KR|OR)[1-6]$' AND expected_name IS NOT NULL AND house IS NULL
      AND doc_key='personnage:'||canonical_ref
      AND audience=CASE WHEN canonical_ref IN ('AE1','VA2','SE2','KR2') THEN 'régie' ELSE 'interprète' END)
    OR
    (audience='régie' AND doc_key IN ('annexe:maisons','annexe:personnages') AND house IS NULL AND canonical_ref IS NULL AND expected_name IS NULL AND person IS NULL AND candidate IS NULL)
  ),
  CHECK((person IS NULL)=(candidate IS NULL)),
  CHECK(NOT released OR (audience<>'régie' AND released_at IS NOT NULL AND released_by IS NOT NULL AND
    (audience='maison' OR person IS NOT NULL)))
);
CREATE UNIQUE INDEX six_seal_one_release ON six_seal_documents(doc_key) WHERE released;
CREATE INDEX six_seal_house_release ON six_seal_documents(house) WHERE released AND audience='maison';
CREATE INDEX six_seal_person_release ON six_seal_documents(person) WHERE released AND audience='interprète';
