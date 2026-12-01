-- Additive. Historic titles, resources and acts are never recomputed.
CREATE TABLE welcome_worlds (
  fief text PRIMARY KEY REFERENCES fiefs, banner text NOT NULL REFERENCES houses,
  profile text NOT NULL CHECK(profile IN ('Agricole','Industriel','Minier rare','Mixte')),
  opening text NOT NULL CHECK(opening IN ('ouvert','réserve','suspendu')),
  published boolean NOT NULL DEFAULT false, content_version text NOT NULL,
  record jsonb NOT NULL
);
CREATE TABLE atlas_reviews (
  asset text PRIMARY KEY, approved boolean NOT NULL DEFAULT false, reviewer uuid REFERENCES accounts,
  reason text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE world_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), house text NOT NULL REFERENCES houses, fief text NOT NULL REFERENCES fiefs,
  banner text NOT NULL REFERENCES houses, status text NOT NULL CHECK(status IN ('active','héritée','expirée','libérée','consommée','invalidée')),
  created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, renewed boolean NOT NULL DEFAULT false,
  confirmed uuid[] NOT NULL DEFAULT '{}', ready uuid[] NOT NULL DEFAULT '{}',
  review_until timestamptz, reason text NOT NULL DEFAULT '', legacy uuid UNIQUE REFERENCES reception_draws
);
CREATE UNIQUE INDEX one_reserved_house ON world_reservations(house) WHERE status IN ('active','héritée');
CREATE UNIQUE INDEX one_reserved_world ON world_reservations(fief) WHERE status IN ('active','héritée');
CREATE TABLE welcome_waitlist (house text PRIMARY KEY REFERENCES houses,banner text NOT NULL REFERENCES houses,
 protected boolean NOT NULL DEFAULT false, joined_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE official_name_history (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fief text NOT NULL REFERENCES fiefs,
 previous_name text NOT NULL, new_name text NOT NULL, actor uuid NOT NULL REFERENCES accounts,
 reason text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE founding_places (house text PRIMARY KEY REFERENCES houses, capital text NOT NULL DEFAULT '',palace text NOT NULL DEFAULT '');
CREATE TABLE welcome_settings (singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),initial_days int NOT NULL DEFAULT 7 CHECK(initial_days>0), renewal_days int NOT NULL DEFAULT 7 CHECK(renewal_days>0),review_days int NOT NULL DEFAULT 7 CHECK(review_days>0));
INSERT INTO welcome_settings DEFAULT VALUES;
-- New catalogue identities cannot collide with historical worlds. Legacy grants remain in their original rows.
-- Keep unexpired assignments made for a qualified, local or directly approved custom world for explicit confirmation.
CREATE FUNCTION import_legacy_reception() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
-- Only a previously registered custom world with a documented productive profile may be inherited.
INSERT INTO welcome_worlds(fief,banner,profile,opening,published,content_version,record)
SELECT r.fief,d.suzerain,r.profile,'ouvert',false,'007',jsonb_build_object('geography',r.source,'biome','Registre antérieur','route',p.reason)
FROM reception_register r JOIN reception_draws d ON d.fief=r.fief JOIN fiefs f ON f.id=r.fief JOIN reception_policies p ON p.fief=r.fief
JOIN houses h ON h.id=d.house
JOIN (VALUES ('valdrenn','Meros',ARRAY['Solance','Halys','Teras']),('varkhan','Veyr',ARRAY['Solance','Teras','Kareth']),('sereim','Halys',ARRAY['Solance','Meros','Kareth']),('aelys','Astréa',ARRAY['Solance','Orvane']),('kryos','Kareth',ARRAY['Veyr','Halys','Orvane']),('ordan','Orvane',ARRAY['Astréa','Kareth','Neris'])) b(id,home,near) ON b.id=d.suzerain
LEFT JOIN reception_passages g ON g.suzerain=b.id AND g.destination=f.system_name
WHERE NOT EXISTS(SELECT FROM world_reservations prior WHERE prior.legacy=d.id) AND d.state='réservé' AND h.overlord=d.suzerain AND f.kind='accueil' AND f.holder IS NULL AND f.ancestral IS NULL AND f.controller IS NULL AND p.viable
 AND (f.reserved_until IS NULL OR f.reserved_until>now()) AND r.profile IN ('Agricole','Industriel','Minier rare','Mixte')
 AND (f.system_name=b.home OR (f.system_name=ANY(b.near) AND g.functional AND g.permitted)) ON CONFLICT DO NOTHING;
INSERT INTO world_reservations(house,fief,banner,status,expires_at,legacy,reason)
SELECT d.house,d.fief,d.suzerain,
 CASE WHEN (f.reserved_until IS NULL OR f.reserved_until>now()) AND f.holder IS NULL AND f.kind='accueil' AND p.viable AND EXISTS (SELECT FROM welcome_worlds e WHERE e.fief=f.id AND e.banner=d.suzerain) AND h.overlord=d.suzerain
 THEN 'héritée' WHEN f.reserved_until<=now() THEN 'expirée' ELSE 'invalidée' END,
 COALESCE(f.reserved_until,now()+interval '7 days'),d.id,'Reprise V1.1 ; vérifier admissibilité et confirmation avant investiture.'
FROM reception_draws d JOIN houses h ON h.id=d.house JOIN fiefs f ON f.id=d.fief LEFT JOIN reception_policies p ON p.fief=d.fief WHERE d.state='réservé' AND f.ancestral IS NULL ON CONFLICT(legacy) DO NOTHING;
-- Single source of live reservations from now on. Former columns stay for old backups.
WITH reopened AS (
 UPDATE houses SET state='correction',revision=revision+1,reason='Confirmez votre monde fondateur puis présentez à nouveau le dossier.'
 WHERE state='soumis' AND NOT (snapshot ? 'world') AND NOT EXISTS(SELECT FROM fiefs f WHERE f.ancestral=houses.id)
 RETURNING id
) INSERT INTO events(action,target,reason) SELECT 'accueil.reprise',id,'Dossier antérieur au choix explicite' FROM reopened;
UPDATE fiefs SET reserved_for=NULL,reserved_until=NULL WHERE reserved_for IS NOT NULL AND ancestral IS NULL;

END $$;
SELECT import_legacy_reception();
