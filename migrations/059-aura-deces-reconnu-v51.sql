-- A player's explicit request and a separate staff decision are both required.
-- Historical ballots and accomplishments remain in their original registers.
CREATE TABLE aura_death_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person uuid NOT NULL REFERENCES people(id),
  requester uuid NOT NULL REFERENCES accounts(id),
  note text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT 'requested' CHECK(state IN ('requested','withdrawn','rejected','recognized')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid REFERENCES accounts(id),
  reason text NOT NULL DEFAULT '',
  CHECK((state='requested')=(decided_at IS NULL)),
  CHECK((state IN ('rejected','recognized'))=(decided_by IS NOT NULL))
);
CREATE UNIQUE INDEX aura_death_one_pending ON aura_death_requests(person) WHERE state='requested';
CREATE TABLE aura_death_recognitions (
  person uuid PRIMARY KEY REFERENCES people(id),
  request uuid NOT NULL UNIQUE REFERENCES aura_death_requests(id),
  recognized_by uuid NOT NULL REFERENCES accounts(id),
  reason text NOT NULL CHECK(length(reason)>=10),
  burned bigint NOT NULL CHECK(burned>=0),
  recognized_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER aura_death_recognition_immutable BEFORE UPDATE OR DELETE ON aura_death_recognitions
  FOR EACH ROW EXECUTE FUNCTION eco_immutable();
