-- Minimal case tracking; existing private help tickets remain the intake.
-- A closed case retains no link to the deleted account or its original ticket.
CREATE TABLE account_erasure_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account uuid REFERENCES accounts(id) ON DELETE SET NULL,
  public_ticket uuid REFERENCES public_support(id) ON DELETE SET NULL,
  receipt_digest text UNIQUE NOT NULL,
  stage text NOT NULL DEFAULT 'demandée' CHECK(stage IN ('demandée','vérifiée','accès fermé','traitée','annulée')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  verified_at timestamptz,
  closed_at timestamptz,
  reviewer uuid REFERENCES accounts(id) ON DELETE SET NULL,
  CHECK(stage<>'traitée' OR (account IS NULL AND public_ticket IS NULL AND closed_at IS NOT NULL))
);
CREATE UNIQUE INDEX erasure_current_account ON account_erasure_cases(account)
 WHERE account IS NOT NULL AND stage IN ('demandée','vérifiée','accès fermé');
CREATE UNIQUE INDEX erasure_public_ticket ON account_erasure_cases(public_ticket) WHERE public_ticket IS NOT NULL;
-- Keep pseudonymous identities separate from ordinary contact blocks.
CREATE TABLE rumor_blocks (
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  owner uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  signature uuid NOT NULL REFERENCES rumor_signatures(person) ON DELETE CASCADE,
  PRIMARY KEY(owner,signature)
);

-- Protect the irreversible stage from legacy suspension/restore paths.
CREATE FUNCTION erasure_prevent_restore() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.suspended AND NOT NEW.suspended AND EXISTS(
  SELECT 1 FROM account_erasure_cases WHERE account=OLD.id AND stage='accès fermé'
 ) THEN RAISE EXCEPTION 'Ce compte est en cours d’effacement.' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER erasure_prevent_restore BEFORE UPDATE OF suspended ON accounts
 FOR EACH ROW EXECUTE FUNCTION erasure_prevent_restore();

CREATE TABLE content_author_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  author uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  surface text NOT NULL CHECK(surface IN ('bibliothèque','révélations','escales')),
  UNIQUE(owner,author,surface), CHECK(owner<>author)
);

-- Retain moderation evidence without exposing removed text or changing game decisions.
ALTER TABLE local_posts ADD COLUMN hidden boolean NOT NULL DEFAULT false;
ALTER TABLE gn_messages ADD COLUMN hidden boolean NOT NULL DEFAULT false;
ALTER TABLE house_board ADD COLUMN hidden boolean NOT NULL DEFAULT false;
INSERT INTO account_erasure_cases(account,receipt_digest,requested_at)
 SELECT DISTINCT ON (s.account) s.account,gen_random_uuid()::text,s.created_at
 FROM support s WHERE s.subject='Suppression de mon compte et de mes données'
 ORDER BY s.account,s.created_at ON CONFLICT DO NOTHING;
INSERT INTO account_erasure_cases(public_ticket,receipt_digest,requested_at)
 SELECT s.id,coalesce(s.tracking,gen_random_uuid()::text),s.created_at
 FROM public_support s WHERE s.subject='Suppression de mon compte et de mes données'
 ON CONFLICT DO NOTHING;
