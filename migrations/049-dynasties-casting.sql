-- Casting identity, historical provenance and RP life are independent.
ALTER TABLE people DROP CONSTRAINT people_check;
ALTER TABLE people ADD CONSTRAINT people_account_or_distribution CHECK (
  (account IS NULL AND (historical OR state='distribution')) OR (account IS NOT NULL AND NOT historical)
);
CREATE OR REPLACE VIEW public_family_people AS SELECT p.id,p.sheet->>'nom' nom FROM people p JOIN houses h ON h.id=p.house
 WHERE p.published AND h.listed AND p.state IN ('actif','historique','distribution') AND h.state IN ('historique','reconnu');

CREATE TABLE dynasty_batches (
 version text PRIMARY KEY, digest text NOT NULL, family_proposals jsonb NOT NULL, court_proposals jsonb NOT NULL,
 approved_at timestamptz, approved_by uuid REFERENCES accounts
);
CREATE TABLE dynasty_roles (
 candidate uuid PRIMARY KEY, ref text NOT NULL UNIQUE, version text NOT NULL REFERENCES dynasty_batches,
 house text NOT NULL REFERENCES houses, draft jsonb NOT NULL, person uuid UNIQUE REFERENCES people,
 review_token uuid NOT NULL DEFAULT gen_random_uuid(), mapped uuid REFERENCES people, consent uuid REFERENCES accounts, status text NOT NULL CHECK(status IN ('archive','réservé','ouvert'))
);
CREATE TABLE dynasty_briefings (
 candidate uuid PRIMARY KEY REFERENCES dynasty_roles, temperament text NOT NULL, objective text NOT NULL,
 profession_hint text NOT NULL, rumor_draft jsonb NOT NULL, staff_note text
);
CREATE TABLE dynasty_court_relations (
 subject uuid REFERENCES people, companion uuid REFERENCES people, kind text NOT NULL, label text NOT NULL,
 source text NOT NULL, PRIMARY KEY(subject,companion,kind), CHECK(subject<>companion)
);
CREATE TABLE casting_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), candidate uuid NOT NULL REFERENCES dynasty_roles,
 applicant uuid NOT NULL REFERENCES accounts, motivation text NOT NULL, availability text NOT NULL, play_style text NOT NULL,
 state text NOT NULL CHECK(state IN ('soumis','refusé','retiré','attribué','terminé')), created_at timestamptz NOT NULL DEFAULT now(),
 decided_by uuid REFERENCES accounts, decided_at timestamptz, ended_at timestamptz, reason text NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX casting_single_request ON casting_requests(candidate,applicant) WHERE state IN ('soumis','attribué');
CREATE UNIQUE INDEX casting_one_performer ON casting_requests(candidate) WHERE state='attribué';
CREATE UNIQUE INDEX casting_one_identity ON casting_requests(applicant) WHERE state='attribué';

-- A separate performance appointment cannot be turned into a second standard character.
CREATE FUNCTION check_casting_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.account IS NOT NULL AND EXISTS (SELECT FROM casting_requests r JOIN dynasty_roles d ON d.candidate=r.candidate
    WHERE r.state='attribué' AND ((r.applicant=NEW.account AND d.person IS DISTINCT FROM NEW.id) OR (d.person=NEW.id AND r.applicant<>NEW.account))) THEN
  RAISE EXCEPTION 'Ce compte interprète déjà un personnage attribué.';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER casting_identity BEFORE INSERT OR UPDATE OF account ON people FOR EACH ROW EXECUTE FUNCTION check_casting_identity();

CREATE VIEW approved_dynasties AS
 SELECT r.person,r.ref,r.house,r.draft->>'role_public_propose' role,r.draft->>'presentation' biography,
 r.draft->>'naissance' birth,r.draft->>'deces' death,r.draft->>'vie' life,r.draft->>'sexe_rp' gender,
 r.draft->>'provenance_dates_liens' source
 FROM dynasty_roles r JOIN dynasty_batches b ON b.version=r.version JOIN people p ON p.id=r.person JOIN houses h ON h.id=p.house
 WHERE b.approved_at IS NOT NULL AND p.published AND h.listed AND p.state IN ('actif','historique','distribution') AND h.state IN ('historique','reconnu');
