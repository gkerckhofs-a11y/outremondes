ALTER TABLE collective_discoveries_v51 ADD COLUMN expansion_open boolean NOT NULL DEFAULT false;
ALTER TABLE collective_discoveries_v51 ADD COLUMN expansion_source text;
ALTER TABLE collective_discoveries_v51 ADD CHECK(NOT expansion_open OR recognized_at IS NOT NULL AND expansion_source IS NOT NULL);

CREATE TABLE collective_claims_v51 (
  id uuid PRIMARY KEY,
  expedition uuid NOT NULL REFERENCES collective_discoveries_v51(expedition),
  house text NOT NULL REFERENCES houses(id),
  declared_by uuid NOT NULL REFERENCES accounts(id),
  cycle integer NOT NULL REFERENCES eco_cycles(number),
  until_cycle integer NOT NULL CHECK(until_cycle=cycle+2),
  declaration text NOT NULL,
  declared_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_at timestamptz,
  withdrawn_by uuid REFERENCES accounts(id),
  CHECK((withdrawn_at IS NULL)=(withdrawn_by IS NULL))
);
CREATE INDEX collective_claim_scope_v51 ON collective_claims_v51(expedition,house,until_cycle);
