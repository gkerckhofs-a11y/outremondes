CREATE TABLE comptoir_concessions (
 id uuid PRIMARY KEY,
 site uuid NOT NULL REFERENCES exploration_sites(id),
 house text NOT NULL REFERENCES houses(id),
 grantor uuid NOT NULL REFERENCES people(id),
 explorer uuid NOT NULL REFERENCES people(id),
 fee integer NOT NULL CHECK(fee BETWEEN 0 AND 1000000),
 days integer NOT NULL CHECK(days BETWEEN 1 AND 90),
 terms text NOT NULL DEFAULT '',
 state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','active','refused','cancelled')),
 expires_at timestamptz NOT NULL,
 accepted_at timestamptz,
 valid_until timestamptz,
 CHECK((accepted_at IS NULL)=(valid_until IS NULL)),
 CHECK(state<>'active' OR valid_until IS NOT NULL),
 CHECK(grantor<>explorer)
);
CREATE UNIQUE INDEX comptoir_one_concession ON comptoir_concessions(site,explorer) WHERE state IN ('offered','active');
CREATE TABLE comptoir_loans (
 id uuid PRIMARY KEY,
 lender uuid NOT NULL REFERENCES people(id),
 borrower uuid NOT NULL REFERENCES people(id),
 principal integer NOT NULL CHECK(principal BETWEEN 1 AND 1000000),
 repayment integer NOT NULL CHECK(repayment BETWEEN principal AND 1000000),
 paid integer NOT NULL DEFAULT 0 CHECK(paid BETWEEN 0 AND repayment),
 due_cycle integer NOT NULL CHECK(due_cycle>0),
 terms text NOT NULL DEFAULT '',
 state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','active','paid','refused','cancelled','defaulted')),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK(lender<>borrower),
 CHECK((state='paid')=(paid=repayment))
);
CREATE TABLE comptoir_loan_payments (
 id uuid PRIMARY KEY,
 loan uuid NOT NULL REFERENCES comptoir_loans(id),
 amount integer NOT NULL CHECK(amount>0),
 actor uuid NOT NULL REFERENCES accounts(id),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE comptoir_testaments (
 person uuid NOT NULL REFERENCES people(id),
 revision integer NOT NULL CHECK(revision>0),
 legacies jsonb NOT NULL CHECK(jsonb_typeof(legacies)='array' AND jsonb_array_length(legacies)<=40),
 note text NOT NULL DEFAULT '',
 signed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(person,revision)
);
CREATE TABLE comptoir_estates (
 person uuid PRIMARY KEY REFERENCES aura_death_recognitions(person),
 revision integer NOT NULL,
 opened_by uuid NOT NULL REFERENCES accounts(id),
 review text NOT NULL CHECK(length(btrim(review))>=10),
 opened_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 FOREIGN KEY(person,revision) REFERENCES comptoir_testaments(person,revision)
);
CREATE TABLE comptoir_estate_acceptances (
 person uuid NOT NULL REFERENCES comptoir_estates(person),
 line uuid NOT NULL,
 beneficiary uuid NOT NULL REFERENCES people(id),
 choice boolean NOT NULL,
 decided_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(person,line)
);
CREATE TABLE comptoir_estate_settlements (
 person uuid NOT NULL REFERENCES comptoir_estates(person),
 line uuid NOT NULL,
 beneficiary uuid NOT NULL REFERENCES people(id),
 actor uuid NOT NULL REFERENCES accounts(id),
 reference uuid NOT NULL UNIQUE,
 result jsonb NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason))>=10),
 settled_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(person,line)
);
CREATE TRIGGER comptoir_testament_history BEFORE UPDATE OR DELETE ON comptoir_testaments FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TRIGGER comptoir_estate_history BEFORE UPDATE OR DELETE ON comptoir_estate_settlements FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TRIGGER comptoir_loan_payment_history BEFORE UPDATE OR DELETE ON comptoir_loan_payments FOR EACH ROW EXECUTE FUNCTION eco_immutable();
