ALTER TABLE comptoir_loans DROP CONSTRAINT comptoir_loans_state_check,
 ADD CONSTRAINT comptoir_loans_state_check CHECK(state IN ('offered','active','paid','refused','cancelled','defaulted','settled')),
 ADD COLUMN waived integer NOT NULL DEFAULT 0 CHECK(waived>=0 AND waived<=repayment-paid),
 ADD CONSTRAINT comptoir_loans_settlement CHECK((state='settled')=(waived>0 AND waived+paid=repayment));
CREATE TABLE comptoir_disputes (
 id uuid PRIMARY KEY, category text NOT NULL CHECK(category IN ('contrat','contrat-collectif','pret','pret-collectif','concession')),
 target uuid NOT NULL, claimant uuid REFERENCES people(id), opened_by uuid NOT NULL REFERENCES accounts(id),
 description text NOT NULL CHECK(length(btrim(description))>=10),
 state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','resolved')),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE UNIQUE INDEX comptoir_dispute_open ON comptoir_disputes(category,target) WHERE state='open';
CREATE TABLE comptoir_dispute_decisions (
 dispute uuid PRIMARY KEY REFERENCES comptoir_disputes(id), registrar uuid NOT NULL REFERENCES accounts(id),
 reference uuid NOT NULL UNIQUE,
 remedy text NOT NULL CHECK(remedy IN ('constat','cloture','remise','remboursement','mandataire')),
 reason text NOT NULL CHECK(length(btrim(reason))>=10),
 result jsonb NOT NULL, decided_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TRIGGER comptoir_dispute_decision_history BEFORE UPDATE OR DELETE ON comptoir_dispute_decisions FOR EACH ROW EXECUTE FUNCTION eco_immutable();
