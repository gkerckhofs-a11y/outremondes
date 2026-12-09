-- V5.1 preparation: PA-dependent workflows cannot be exposed under Aura until
-- they have their own approved Aura policies and migration of in-flight work.
-- Historical cycles and their immutable PA ledgers remain intact.
CREATE OR REPLACE FUNCTION prevent_aura_pa_overlap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='aura_settings' THEN
    IF NEW.enabled AND (
      EXISTS(SELECT 1 FROM individual_module_settings
        WHERE enabled AND module IN ('pa','ateliers','exploration','renseignement')) OR
      EXISTS(SELECT 1 FROM individual_cycle_modules m JOIN eco_cycles c ON c.number=m.cycle
        WHERE m.module IN ('pa','ateliers','exploration','renseignement')
          AND c.state='ouvert' AND statement_timestamp()>=c.starts AND statement_timestamp()<c.ends) OR
      EXISTS(SELECT 1 FROM pro_slots s JOIN eco_cycles c ON c.number=s.cycle
        WHERE s.pa_cost IS NOT NULL AND s.state='réservée'
          AND c.state='ouvert' AND statement_timestamp()>=c.starts AND statement_timestamp()<c.ends)
    ) THEN RAISE EXCEPTION 'Fermez les PA et les parcours qui en dépendent avant de mettre en service l’Aura.'; END IF;
  ELSIF TG_TABLE_NAME='individual_module_settings' THEN
    IF NEW.enabled AND NEW.module='pa' AND EXISTS(SELECT 1 FROM aura_settings WHERE enabled)
    THEN RAISE EXCEPTION 'Les PA ne peuvent être ouverts avec l’Aura.'; END IF;
    IF NEW.enabled AND NEW.module IN ('ateliers','exploration','renseignement')
      AND EXISTS(SELECT 1 FROM aura_settings WHERE enabled)
    THEN RAISE EXCEPTION 'Ce parcours dépend encore des PA et ne peut pas être ouvert avec l’Aura.'; END IF;
  ELSIF TG_TABLE_NAME='individual_cycle_modules' THEN
    IF NEW.module IN ('pa','ateliers','exploration','renseignement')
      AND EXISTS(SELECT 1 FROM aura_settings WHERE enabled)
      AND EXISTS(SELECT 1 FROM eco_cycles c WHERE c.number=NEW.cycle AND c.state='ouvert'
        AND statement_timestamp()>=c.starts AND statement_timestamp()<c.ends)
    THEN RAISE EXCEPTION 'Ce parcours dépend encore des PA et ne peut pas être ouvert avec l’Aura.'; END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER aura_without_pa_dependent_cycle BEFORE INSERT OR UPDATE ON individual_cycle_modules
  FOR EACH ROW EXECUTE FUNCTION prevent_aura_pa_overlap();
