ALTER TABLE individual_module_settings
  DROP CONSTRAINT individual_module_settings_module_check,
  ADD CONSTRAINT individual_module_settings_module_check
    CHECK (module IN ('distribution','pa','lettres','possessions'));

ALTER TABLE individual_cycle_modules
  DROP CONSTRAINT individual_cycle_modules_module_check,
  ADD CONSTRAINT individual_cycle_modules_module_check
    CHECK (module IN ('distribution','pa','lettres','possessions'));
