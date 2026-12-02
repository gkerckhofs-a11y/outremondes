-- Drafts, active characters and submitted versions use the same JSON sheet format.
-- Absent legacy preferences stay absent. Disclosure is opt-in even for old pronouns.
CREATE OR REPLACE FUNCTION public_rp_identity(s jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'formeAdresse', CASE WHEN s->>'diffusionAdresse' = 'publique' THEN nullif(s->>'formeAdresse','') END,
    'genre', CASE WHEN s->>'diffusionIdentité' = 'publique' THEN nullif(s->>'genre','') END,
    'autodésignation', CASE WHEN s->>'diffusionIdentité' = 'publique' AND s->>'genre' = 'autre' THEN nullif(s->>'autodésignation','') END,
    'pronoms', CASE WHEN s->>'diffusionIdentité' = 'publique' THEN nullif(s->>'pronoms','') END
  ))
$$;

CREATE OR REPLACE FUNCTION valid_rp_identity(s jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT coalesce(s->>'genre','') IN ('','femme','homme','autre')
     AND coalesce(s->>'formeAdresse','') IN ('','masculine','féminine','neutre')
     AND coalesce(s->>'diffusionIdentité','') IN ('','privée','publique')
     AND coalesce(s->>'diffusionAdresse','') IN ('','privée','publique')
     AND (coalesce(s->>'autodésignation','') = '' OR s->>'genre' IS NOT DISTINCT FROM 'autre')
     AND length(coalesce(s->>'autodésignation','')) <= 80
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='people'::regclass AND conname='people_identity_rp') THEN
    ALTER TABLE people ADD CONSTRAINT people_identity_rp CHECK (valid_rp_identity(sheet)) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='sheet_versions'::regclass AND conname='version_identity_rp') THEN
    ALTER TABLE sheet_versions ADD CONSTRAINT version_identity_rp CHECK (valid_rp_identity(sheet)) NOT VALID;
  END IF;
END $$;
