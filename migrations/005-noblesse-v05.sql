-- The rules used to activate an existing character remain part of that character's history.
ALTER TABLE campaign ADD COLUMN IF NOT EXISTS reference_rules text NOT NULL DEFAULT 'V0.5';
ALTER TABLE titles ADD COLUMN IF NOT EXISTS ended_at timestamptz;
ALTER TABLE grants ALTER COLUMN rules SET DEFAULT 'V0.5';
ALTER TABLE acts ALTER COLUMN rules SET DEFAULT 'V0.5';

CREATE TABLE IF NOT EXISTS lineage_declarations (
  person uuid NOT NULL REFERENCES people, revision integer NOT NULL CHECK (revision > 0),
  situation text CHECK (situation IN ('LINEAGE','RETINUE','EXTERNAL_NOBLE')),
  lineage text REFERENCES houses, basis text CHECK (basis IN ('ADMISSION','FILIATION','ADOPTION')),
  family_link uuid REFERENCES family, provenance text NOT NULL DEFAULT '',
  consent boolean NOT NULL DEFAULT false, visibility text NOT NULL DEFAULT 'PRIVATE' CHECK (visibility IN ('PUBLIC','PRIVATE')),
  status text NOT NULL CHECK (status IN ('NONE','PENDING','LEGACY_REVIEW','ACCEPTED','DECLINED','SUPERSEDED')),
  archive_citer uuid REFERENCES accounts, archive_reference text,
  CHECK ((archive_citer IS NULL)=(archive_reference IS NULL)),
  decided_by uuid REFERENCES accounts, decision_note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(person,revision),
  CHECK (situation IS NULL OR situation='RETINUE' OR (lineage IS NOT NULL AND basis IS NOT NULL)),
  CHECK (basis NOT IN ('FILIATION','ADOPTION') OR family_link IS NOT NULL)
);

-- An act issues at most one decision for a given declaration or foundation.
CREATE TABLE IF NOT EXISTS nobility_acts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  act_type text NOT NULL CHECK (act_type IN ('FOUNDATION','CHARTER','ADMISSION','KNIGHTHOOD','IMPERIAL_ENNOBLEMENT')),
  house text REFERENCES houses, lineage_name text,
  foundation_act uuid UNIQUE REFERENCES acts, person uuid REFERENCES people, declaration_revision integer,
  signer uuid NOT NULL REFERENCES accounts, attest text NOT NULL, signed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(person,declaration_revision) REFERENCES lineage_declarations(person,revision),
  UNIQUE(person,declaration_revision),
  CHECK ((act_type='FOUNDATION')=(foundation_act IS NOT NULL)),
  CHECK ((act_type IN ('FOUNDATION','CHARTER'))=(person IS NULL)),
  CHECK ((act_type='ADMISSION')=(declaration_revision IS NOT NULL)),
  CHECK (act_type NOT IN ('FOUNDATION','CHARTER','ADMISSION') OR house IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS charter_per_lineage ON nobility_acts(house) WHERE lineage_name IS NOT NULL;

CREATE TABLE IF NOT EXISTS nobility_recognitions (
  person uuid NOT NULL REFERENCES people, kind text NOT NULL CHECK (kind IN ('TITLE','LINEAGE','MERIT')),
  source uuid NOT NULL REFERENCES nobility_acts, declaration_revision integer,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REVOKED')),
  visibility text NOT NULL CHECK (visibility IN ('PUBLIC','PRIVATE')),
  effective_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz, revoked_by uuid REFERENCES accounts,
  revoke_reason text NOT NULL DEFAULT '', PRIMARY KEY(person,kind,source),
  FOREIGN KEY(person,declaration_revision) REFERENCES lineage_declarations(person,revision),
  CHECK ((kind='LINEAGE')=(declaration_revision IS NOT NULL)),
  CHECK ((status='REVOKED')=(revoked_at IS NOT NULL AND revoked_by IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS current_nobility ON nobility_recognitions(person,kind) WHERE status='ACTIVE';

-- The six ducal lineages are named explicitly in the Livre des Maisons. Affiliation is not evidence for an individual.
CREATE OR REPLACE VIEW noble_lineages AS
SELECT id AS id,name FROM houses WHERE state='historique' AND id IN ('valdrenn','varkhan','sereim','aelys','kryos','ordan')
UNION ALL SELECT house,lineage_name FROM nobility_acts WHERE lineage_name IS NOT NULL;
CREATE OR REPLACE VIEW public_nobility AS
SELECT person, true AS eligible, coalesce(array_agg(DISTINCT kind ORDER BY kind)
   FILTER (WHERE visibility='PUBLIC'),ARRAY[]::text[]) AS public_kinds
FROM nobility_recognitions WHERE status='ACTIVE' GROUP BY person;

-- Backfill only a real, matching title linked to an existing recognition act.
INSERT INTO nobility_acts(id,act_type,house,foundation_act,signer,attest,signed_at)
SELECT a.id,'FOUNDATION',a.house,a.id,a.actor,'Titre de Lord attesté par le registre des titres.',a.created_at
FROM acts a JOIN titles t ON t.act=a.id AND t.house=a.house WHERE a.kind='reconnaissance'
ON CONFLICT DO NOTHING;
INSERT INTO nobility_recognitions(person,kind,source,visibility,effective_at)
SELECT t.person,'TITLE',na.id,'PUBLIC',na.signed_at FROM titles t
JOIN nobility_acts na ON na.foundation_act=t.act AND na.house=t.house WHERE t.ended_at IS NULL
ON CONFLICT DO NOTHING;

-- Leave ambiguous pre-existing claims for review, retaining all original sheets and family links.
INSERT INTO lineage_declarations(person,revision,provenance,status,created_at)
SELECT p.id,1,p.sheet->>'prétention','LEGACY_REVIEW',
  coalesce((SELECT max(v.created_at) FROM sheet_versions v WHERE v.person=p.id),
    p.active_at,(SELECT a.created_at FROM accounts a WHERE a.id=p.account),
    (SELECT h.created_at FROM houses h WHERE h.id=p.house),now()) FROM people p
WHERE btrim(coalesce(p.sheet->>'prétention',''))<>'' AND NOT EXISTS(SELECT 1 FROM lineage_declarations d WHERE d.person=p.id)
ON CONFLICT DO NOTHING;

-- A recognition cannot cite an unsigned reference or an act unrelated to its beneficiary.
CREATE OR REPLACE FUNCTION check_nobility_provenance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE proof nobility_acts%ROWTYPE;
BEGIN
  SELECT * INTO STRICT proof FROM nobility_acts WHERE id=NEW.source;
  IF NEW.kind='TITLE' AND proof.act_type='FOUNDATION' AND EXISTS(
    SELECT 1 FROM titles t WHERE t.person=NEW.person AND t.house=proof.house AND t.act=proof.foundation_act) THEN RETURN NEW; END IF;
  IF NEW.kind='MERIT' AND proof.act_type IN ('KNIGHTHOOD','IMPERIAL_ENNOBLEMENT') AND proof.person=NEW.person THEN RETURN NEW; END IF;
  IF NEW.kind='LINEAGE' AND EXISTS(SELECT 1 FROM lineage_declarations d
    WHERE d.person=NEW.person AND d.revision=NEW.declaration_revision AND d.lineage=proof.house AND
    (d.consent OR (d.archive_citer IS NOT NULL AND d.archive_citer<>proof.signer AND EXISTS(SELECT 1 FROM people p WHERE p.id=d.person AND p.historical)))) AND (
    (proof.act_type='ADMISSION' AND proof.person=NEW.person AND proof.declaration_revision=NEW.declaration_revision)
    OR (proof.act_type='FOUNDATION' AND EXISTS(SELECT 1 FROM acts a,
        jsonb_array_elements(coalesce(a.details->'nobles','[]'::jsonb)) n
        WHERE a.id=proof.foundation_act AND n->>'person'=NEW.person::text AND n->>'revision'=NEW.declaration_revision::text))) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Acte sans provenance canonique pour cette reconnaissance' USING ERRCODE='23514';
END $$;
CREATE OR REPLACE TRIGGER verify_nobility_source BEFORE INSERT OR UPDATE OF person,kind,source,declaration_revision ON nobility_recognitions
FOR EACH ROW EXECUTE FUNCTION check_nobility_provenance();
