CREATE TABLE comptoir_company_supply (
 id uuid PRIMARY KEY, company uuid NOT NULL REFERENCES comptoir_companies(id),
 proposer uuid NOT NULL REFERENCES people(id), supplier uuid NOT NULL REFERENCES people(id),
 model uuid NOT NULL REFERENCES possession_models(id),
 units integer NOT NULL CHECK(units BETWEEN 1 AND 1000),
 unit_price integer NOT NULL CHECK(unit_price BETWEEN 1 AND 1000000),
 cycles integer NOT NULL CHECK(cycles BETWEEN 1 AND 12), start_cycle integer NOT NULL CHECK(start_cycle>0),
 partial boolean NOT NULL, delivered integer NOT NULL DEFAULT 0 CHECK(delivered>=0 AND delivered<=units*cycles),
 terms text NOT NULL DEFAULT '', state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','active','done','cancelled','expired')),
 company_cancel boolean NOT NULL DEFAULT false, supplier_cancel boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK(units::bigint*unit_price*cycles<=1000000), CHECK((state='done')=(delivered=units*cycles)), CHECK(proposer<>supplier)
);
CREATE TABLE comptoir_company_deliveries (
 id uuid PRIMARY KEY REFERENCES comptoir_company_assets(id), contract uuid NOT NULL REFERENCES comptoir_company_supply(id),
 cycle integer NOT NULL REFERENCES eco_cycles(number), units integer NOT NULL CHECK(units>0),
 credits integer NOT NULL CHECK(credits>0), created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE comptoir_company_loans (
 id uuid PRIMARY KEY, company uuid NOT NULL REFERENCES comptoir_companies(id),
 proposer uuid NOT NULL REFERENCES people(id), counterparty uuid NOT NULL REFERENCES people(id), company_borrows boolean NOT NULL,
 principal integer NOT NULL CHECK(principal BETWEEN 1 AND 1000000), repayment integer NOT NULL CHECK(repayment BETWEEN principal AND 1000000),
 paid integer NOT NULL DEFAULT 0 CHECK(paid BETWEEN 0 AND repayment), waived integer NOT NULL DEFAULT 0 CHECK(waived>=0 AND waived<=repayment-paid),
 due_cycle integer NOT NULL CHECK(due_cycle>0), terms text NOT NULL DEFAULT '',
 state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','active','paid','refused','cancelled','defaulted','settled')),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(), CHECK(proposer<>counterparty),
 CHECK((state='paid')=(paid=repayment)), CHECK((state='settled')=(waived>0 AND waived+paid=repayment))
);
CREATE TABLE comptoir_company_loan_payments (
 id uuid PRIMARY KEY, loan uuid NOT NULL REFERENCES comptoir_company_loans(id), amount integer NOT NULL CHECK(amount>0),
 actor uuid NOT NULL REFERENCES accounts(id), created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TRIGGER comptoir_company_delivery_history BEFORE UPDATE OR DELETE ON comptoir_company_deliveries FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TRIGGER comptoir_company_loan_payment_history BEFORE UPDATE OR DELETE ON comptoir_company_loan_payments FOR EACH ROW EXECUTE FUNCTION eco_immutable();
