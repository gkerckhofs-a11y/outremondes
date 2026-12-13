-- V6.0 : organisations civiles. No money or possessions are minted.
CREATE TABLE comptoir_shops (
 id uuid PRIMARY KEY,
 owner uuid NOT NULL UNIQUE REFERENCES people(id),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 100),
 description text NOT NULL DEFAULT '',
 motto text NOT NULL DEFAULT '',
 world text REFERENCES fiefs(id),
 active boolean NOT NULL DEFAULT true,
 revision integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE UNIQUE INDEX comptoir_shop_name ON comptoir_shops(lower(name));
CREATE TABLE comptoir_shop_offers (
 offer uuid PRIMARY KEY REFERENCES possession_trades(id),
 shop uuid NOT NULL REFERENCES comptoir_shops(id),
 linked_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE comptoir_companies (
 id uuid PRIMARY KEY,
 founder uuid NOT NULL REFERENCES people(id),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 100),
 statutes text NOT NULL CHECK(length(btrim(statutes))>=10),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','active','cancelled')),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE UNIQUE INDEX comptoir_company_name ON comptoir_companies(lower(name));
CREATE TABLE comptoir_company_members (
 company uuid NOT NULL REFERENCES comptoir_companies(id),
 person uuid NOT NULL REFERENCES people(id),
 shares integer NOT NULL CHECK(shares BETWEEN 1 AND 10000),
 capital integer NOT NULL CHECK(capital BETWEEN 0 AND 1000000),
 role text NOT NULL DEFAULT 'associé' CHECK(role IN ('directeur','trésorier','achats','ventes','associé')),
 consent boolean NOT NULL DEFAULT false,
 PRIMARY KEY(company,person)
);
CREATE TABLE comptoir_company_votes (
 id uuid PRIMARY KEY,
 company uuid NOT NULL REFERENCES comptoir_companies(id),
 proposer uuid NOT NULL REFERENCES people(id),
 kind text NOT NULL CHECK(kind IN ('distribution','mandat')),
 amount integer NOT NULL DEFAULT 0 CHECK(amount BETWEEN 0 AND 1000000),
 nominee uuid REFERENCES people(id),
 role text CHECK(role IN ('directeur','trésorier','achats','ventes','associé')),
 state text NOT NULL DEFAULT 'open' CHECK(state IN ('open','adopted','rejected','cancelled')),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK((kind='distribution' AND amount>0 AND nominee IS NULL AND role IS NULL) OR
       (kind='mandat' AND amount=0 AND nominee IS NOT NULL AND role IS NOT NULL))
);
CREATE TABLE comptoir_company_ballots (
 proposal uuid NOT NULL REFERENCES comptoir_company_votes(id),
 voter uuid NOT NULL REFERENCES people(id),
 shares integer NOT NULL CHECK(shares BETWEEN 1 AND 10000),
 choice boolean NOT NULL,
 PRIMARY KEY(proposal,voter)
);
CREATE TABLE comptoir_business_receipts (
 id uuid PRIMARY KEY,
 actor uuid NOT NULL REFERENCES accounts(id),
 fingerprint text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TRIGGER comptoir_business_receipt_history BEFORE UPDATE OR DELETE ON comptoir_business_receipts FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TRIGGER comptoir_company_ballot_history BEFORE UPDATE OR DELETE ON comptoir_company_ballots FOR EACH ROW EXECUTE FUNCTION eco_immutable();
