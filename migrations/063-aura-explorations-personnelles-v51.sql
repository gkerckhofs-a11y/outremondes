-- Keep historical PA expenditure immutable; new personal site visits use no PA or Aura.
ALTER TABLE individual_expeditions ADD COLUMN aura_free boolean NOT NULL DEFAULT false;

-- Refuse the Aura switch while a non-workshop professional action is still
-- reserved on the former free-slot path. Ordinary workshop preparations keep
-- their own component and slot rules; PA-funded preparations still block it.
CREATE OR REPLACE FUNCTION prevent_aura_pa_overlap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='aura_settings' THEN
    IF NEW.enabled AND (
      EXISTS(SELECT 1 FROM individual_module_settings
        WHERE enabled AND module IN ('pa','renseignement')) OR
      EXISTS(SELECT 1 FROM individual_cycle_modules m JOIN eco_cycles c ON c.number=m.cycle
        WHERE m.module IN ('pa','renseignement')
          AND c.state='ouvert' AND statement_timestamp()>=c.starts AND statement_timestamp()<c.ends) OR
      EXISTS(SELECT 1 FROM pro_slots s JOIN eco_cycles c ON c.number=s.cycle
        WHERE s.pa_cost IS NOT NULL AND s.state='réservée'
          AND c.state='ouvert' AND statement_timestamp()>=c.starts AND statement_timestamp()<c.ends) OR
      EXISTS(SELECT 1 FROM craft_orders j JOIN pro_slots s ON s.cycle=j.cycle AND s.person=j.person
        AND s.ref=j.id WHERE j.state='préparé' AND s.pa_cost IS NOT NULL) OR
      EXISTS(SELECT 1 FROM pro_slots s WHERE s.state='réservée' AND
        NOT EXISTS(SELECT 1 FROM craft_orders j WHERE j.id=s.ref AND j.cycle=s.cycle AND j.person=s.person))
    ) THEN RAISE EXCEPTION 'Fermez les PA, les parcours qui en dépendent et les actes professionnels réservés avant de mettre en service l’Aura.'; END IF;
  ELSIF TG_TABLE_NAME='individual_module_settings' THEN
    IF NEW.enabled AND NEW.module='pa' AND EXISTS(SELECT 1 FROM aura_settings WHERE enabled)
    THEN RAISE EXCEPTION 'Les PA ne peuvent être ouverts avec l’Aura.'; END IF;
    IF NEW.enabled AND NEW.module IN ('renseignement')
      AND EXISTS(SELECT 1 FROM aura_settings WHERE enabled)
    THEN RAISE EXCEPTION 'Ce parcours de renseignement dépend encore des PA et ne peut pas être ouvert avec l’Aura.'; END IF;
  ELSIF TG_TABLE_NAME='individual_cycle_modules' THEN
    IF NEW.module IN ('pa','renseignement')
      AND EXISTS(SELECT 1 FROM aura_settings WHERE enabled)
      AND EXISTS(SELECT 1 FROM eco_cycles c WHERE c.number=NEW.cycle AND c.state='ouvert'
        AND statement_timestamp()>=c.starts AND statement_timestamp()<c.ends)
    THEN RAISE EXCEPTION 'Ce parcours de renseignement dépend encore des PA et ne peut pas être ouvert avec l’Aura.'; END IF;
  END IF;
  RETURN NEW;
END $$;
