-- A test-only proposed price. No public activation or silent PA conversion.
CREATE TABLE aura_action_policies (
  code text PRIMARY KEY,
  version text NOT NULL CHECK(version<>''),
  points integer NOT NULL CHECK(points BETWEEN 1 AND 1000),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO aura_action_policies(code,version,points,enabled)
VALUES('renseignement-exact','V5.1-essai-1',3,false);
ALTER TABLE war_intelligence ADD COLUMN aura_cost integer CHECK(aura_cost>0),
  ADD COLUMN aura_policy text,
  ADD CONSTRAINT war_intelligence_aura_terms CHECK ((aura_cost IS NULL) = (aura_policy IS NULL));

-- Personal exploration and exact intelligence can be switched on without PA;
-- existing PA and in-flight professional reservations still block the switch.
CREATE OR REPLACE FUNCTION prevent_aura_pa_overlap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='aura_settings' THEN
    IF NEW.enabled AND (
      EXISTS(SELECT 1 FROM individual_module_settings WHERE enabled AND module='pa') OR
      EXISTS(SELECT 1 FROM individual_cycle_modules m JOIN eco_cycles c ON c.number=m.cycle
        WHERE m.module='pa' AND c.state='ouvert' AND statement_timestamp()>=c.starts AND statement_timestamp()<c.ends) OR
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
  ELSIF TG_TABLE_NAME='individual_cycle_modules' THEN
    IF NEW.module='pa' AND EXISTS(SELECT 1 FROM aura_settings WHERE enabled)
      AND EXISTS(SELECT 1 FROM eco_cycles c WHERE c.number=NEW.cycle AND c.state='ouvert'
        AND statement_timestamp()>=c.starts AND statement_timestamp()<c.ends)
    THEN RAISE EXCEPTION 'Les PA ne peuvent être ouverts avec l’Aura.'; END IF;
  END IF;
  RETURN NEW;
END $$;
