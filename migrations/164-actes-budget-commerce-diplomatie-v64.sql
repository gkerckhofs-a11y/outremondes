-- Extension additive du registre des propositions privées.
ALTER TABLE house_act_drafts_v64 DROP CONSTRAINT house_act_drafts_v64_kind_check;
ALTER TABLE house_act_drafts_v64 ADD CONSTRAINT house_act_drafts_v64_kind_check
 CHECK(kind IN ('construction','convoi','budget','vente','alliance'));
-- Une prévision approuvée reste documentaire. Sa référence d'exécution désigne
-- le dossier lui-même, sans créer ni mouvement comptable ni ordre de dépense.

-- La diplomatie reste indépendante de l’ouverture des cycles économiques.
ALTER TABLE house_act_drafts_v64 ALTER COLUMN cycle DROP NOT NULL;
ALTER TABLE house_act_drafts_v64 ADD CONSTRAINT house_act_cycle_kind_v64
 CHECK((kind='alliance')=(cycle IS NULL));
