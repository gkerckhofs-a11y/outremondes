ALTER TABLE oracle_budget_policies DROP CONSTRAINT oracle_budget_policies_mode_check,
  ADD CONSTRAINT oracle_budget_policies_mode_check CHECK (mode IN ('désactivée','recette','active','suspendue'));

ALTER TABLE oracle_generation_ledger DROP CONSTRAINT oracle_generation_ledger_provider_check,
  ADD CONSTRAINT oracle_generation_ledger_provider_check CHECK (provider IN ('simulation','gemini')),
  ADD COLUMN model text,
  ADD CONSTRAINT oracle_generation_model CHECK ((provider='gemini')=(model IS NOT NULL));

ALTER TABLE oracle_previews ADD COLUMN result jsonb CHECK (jsonb_typeof(result)='object');

ALTER TABLE oracle_verses DROP CONSTRAINT oracle_verses_kind_check,
  ADD CONSTRAINT oracle_verses_kind_check CHECK (kind IN
    ('simulation','documentaire','citation','verset','méditation','synthèse'));
