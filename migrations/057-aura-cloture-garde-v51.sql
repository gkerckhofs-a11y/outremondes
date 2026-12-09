-- Safety gates for the later death workflow. No death action or automatic closure is created here.
CREATE FUNCTION guard_aura_wallet_closure() RETURNS trigger LANGUAGE plpgsql AS $$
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
     EXISTS(SELECT 1 FROM aura_gifts WHERE state='offered' AND (sender=NEW.person OR recipient=NEW.person)) OR
     EXISTS(SELECT 1 FROM aura_ballots b JOIN political_polls p ON p.id=b.poll
       WHERE b.person=NEW.person AND p.result IS NULL) THEN
    RAISE EXCEPTION 'Résolvez les engagements ouverts avant de clore le Nexus.';
  END IF;
  IF coalesce((SELECT total FROM eco_balances
    WHERE owner='personne:'||NEW.person::text AND resource='I' AND fief IS NULL),0)<>0 THEN
    RAISE EXCEPTION 'Le solde d’Aura doit retourner au Souffle avant la clôture.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aura_closure_guard BEFORE INSERT OR UPDATE ON aura_wallets
  FOR EACH ROW EXECUTE FUNCTION guard_aura_wallet_closure();

CREATE FUNCTION guard_closed_aura_move() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.resource='I' AND EXISTS(SELECT 1 FROM aura_wallets w WHERE w.closed_at IS NOT NULL
    AND ('personne:'||w.person::text=NEW.debit OR 'personne:'||w.person::text=NEW.credit)) THEN
    RAISE EXCEPTION 'Aucune écriture d’Aura n’est possible sur un Nexus clos.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER closed_nexus_no_move BEFORE INSERT ON eco_moves
  FOR EACH ROW EXECUTE FUNCTION guard_closed_aura_move();
