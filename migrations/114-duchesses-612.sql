CREATE OR REPLACE VIEW approved_dynasties AS
 SELECT r.person,r.ref,r.house,coalesce(ducal.details->>'label',r.draft->>'role_public_propose') role,
 r.draft->>'presentation' biography,r.draft->>'naissance' birth,r.draft->>'deces' death,r.draft->>'vie' life,
 r.draft->>'sexe_rp' gender,r.draft->>'provenance_dates_liens' source
 FROM dynasty_roles r JOIN dynasty_batches b ON b.version=r.version JOIN people p ON p.id=r.person JOIN houses h ON h.id=p.house
 LEFT JOIN acts ducal ON ducal.house=r.house AND ducal.kind='attestation-duchesse-612'
   AND ducal.details->>'person' = r.person::text AND ducal.details->>'ref'=r.ref
 WHERE b.approved_at IS NOT NULL AND p.published AND h.listed AND p.state IN ('actif','historique','distribution') AND h.state IN ('historique','reconnu');
