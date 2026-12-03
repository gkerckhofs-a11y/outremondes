ALTER TABLE individual_module_settings
  DROP CONSTRAINT individual_module_settings_module_check,
  ADD CONSTRAINT individual_module_settings_module_check
    CHECK (module IN ('distribution','pa','lettres','possessions','voyages','exploration'));

ALTER TABLE individual_cycle_modules
  DROP CONSTRAINT individual_cycle_modules_module_check,
  ADD CONSTRAINT individual_cycle_modules_module_check
    CHECK (module IN ('distribution','pa','lettres','possessions','voyages','exploration'));

ALTER TABLE pro_slots
  DROP CONSTRAINT pro_slots_kind_check,
  ADD CONSTRAINT pro_slots_kind_check
    CHECK (kind IN ('commande','étude','œuvre','recherche','analyse','exploration'));
