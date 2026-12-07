-- New proposals share the political register, its electorate and its versioned signatures.
ALTER TABLE political_texts DROP CONSTRAINT political_texts_kind_check,
  DROP CONSTRAINT political_texts_state_check, DROP CONSTRAINT political_texts_check;
ALTER TABLE political_texts
  ADD COLUMN oath_action text CHECK (oath_action IN ('demander','inféoder','rompre')),
  ADD COLUMN sponsor_house text REFERENCES houses,
  ADD COLUMN dispatched_at timestamptz,
  ADD COLUMN effective_at timestamptz,
  ADD COLUMN prior_liege text REFERENCES houses,
  ADD CHECK (kind IN ('loi','alliance','serment')),
  ADD CHECK (state IN ('contrôle','débat','vote','ratifié','publié','signé','rejeté','remplacé','retiré')),
  ADD CHECK ((kind='loi' AND first_house IS NULL AND second_house IS NULL)
    OR (kind='alliance' AND first_house IS NOT NULL AND second_house IS NOT NULL AND first_house<>second_house)
    OR (kind='serment' AND first_house IS NOT NULL AND (second_house IS NOT NULL OR oath_action='rompre')
       AND first_house IS DISTINCT FROM second_house AND (sponsor_house=first_house OR sponsor_house=second_house))),
  ADD CHECK ((kind='serment')=(oath_action IS NOT NULL) AND (kind='serment')=(sponsor_house IS NOT NULL));
CREATE UNIQUE INDEX one_open_feudal_request ON political_texts(first_house, coalesce(second_house,''),oath_action)
  WHERE kind='serment' AND (state='débat' OR (state='signé' AND effective_at IS NULL));
ALTER TABLE notifications ADD COLUMN political_document uuid;
-- A notification can outlive a dossier when restoring an older snapshot; reads recheck visibility.

