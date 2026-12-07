CREATE TABLE war_illustrations (
  id uuid PRIMARY KEY,
  formation text NOT NULL REFERENCES war_groups,
  house text NOT NULL REFERENCES houses,
  client uuid NOT NULL REFERENCES people,
  artist uuid REFERENCES people,
  brief text NOT NULL CHECK (btrim(brief) <> ''),
  state text NOT NULL DEFAULT 'commandée'
    CHECK (state IN ('commandée','proposée','publiée','classée','annulée')),
  image uuid UNIQUE REFERENCES media,
  signature text,
  alt text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (image IS NULL OR (artist IS NOT NULL AND btrim(signature) <> '' AND btrim(alt) <> '' AND signature IS NOT NULL AND alt IS NOT NULL)),
  CHECK (state NOT IN ('proposée','publiée','classée') OR image IS NOT NULL)
);
CREATE UNIQUE INDEX war_illustration_en_cours ON war_illustrations(formation) WHERE state IN ('commandée','proposée');
CREATE UNIQUE INDEX war_illustration_affichee ON war_illustrations(formation) WHERE state='publiée';
