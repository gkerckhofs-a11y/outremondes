-- A deposited ballot was irrevocably consumed at submission. Its weight survives
-- the elector's death; only uncommitted reserves block closure.
CREATE OR REPLACE FUNCTION guard_aura_wallet_closure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.closed_at IS NULL THEN
    IF TG_OP='UPDATE' AND OLD.closed_at IS NOT NULL THEN
      RAISE EXCEPTION 'Un Nexus clos ne peut pas être rouvert implicitement.';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND OLD.closed_at IS NOT NULL THEN
    IF NEW.closed_at IS DISTINCT FROM OLD.closed_at OR NEW.close_reference IS DISTINCT FROM OLD.close_reference THEN
      RAISE EXCEPTION 'La clôture du Nexus est immuable.';
    END IF;
    RETURN NEW;
  END IF;
  IF EXISTS(SELECT 1 FROM aura_reservations WHERE person=NEW.person AND state='reserved') OR
     EXISTS(SELECT 1 FROM aura_gifts WHERE state='offered' AND (sender=NEW.person OR recipient=NEW.person)) THEN
    RAISE EXCEPTION 'Résolvez les engagements non déposés avant de clore le Nexus.';
  END IF;
  IF coalesce((SELECT total FROM eco_balances
    WHERE owner='personne:'||NEW.person::text AND resource='I' AND fief IS NULL),0)<>0 THEN
    RAISE EXCEPTION 'Le solde d’Aura doit retourner au Souffle avant la clôture.';
  END IF;
  RETURN NEW;
END $$;
