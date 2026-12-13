CREATE TABLE comptoir_supply_contracts (
 id uuid PRIMARY KEY,
 buyer uuid NOT NULL REFERENCES people(id),
 invited uuid REFERENCES people(id),
 supplier uuid REFERENCES people(id),
 model uuid NOT NULL REFERENCES possession_models(id),
 units integer NOT NULL CHECK(units BETWEEN 1 AND 1000),
 unit_price integer NOT NULL CHECK(unit_price BETWEEN 1 AND 1000000),
 cycles integer NOT NULL CHECK(cycles BETWEEN 1 AND 12),
 start_cycle integer NOT NULL CHECK(start_cycle>0),
 partial boolean NOT NULL,
 description text NOT NULL DEFAULT '',
 delivered integer NOT NULL DEFAULT 0 CHECK(delivered>=0 AND delivered<=units*cycles),
 state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','active','done','cancelled','expired')),
 buyer_cancel boolean NOT NULL DEFAULT false,
 supplier_cancel boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK(units::bigint*unit_price*cycles<=1000000),
 CHECK(buyer<>invited AND buyer<>supplier),
 CHECK(invited IS NULL OR supplier IS NULL OR invited=supplier),
 CHECK(state NOT IN ('active','done') OR supplier IS NOT NULL)
);
CREATE TABLE comptoir_supply_deliveries (
 id uuid PRIMARY KEY,
 contract uuid NOT NULL REFERENCES comptoir_supply_contracts(id),
 cycle integer NOT NULL REFERENCES eco_cycles(number),
 item uuid NOT NULL REFERENCES possessions(id),
 received uuid NOT NULL REFERENCES possessions(id),
 supplier uuid NOT NULL REFERENCES people(id),
 units integer NOT NULL CHECK(units>0),
 credits integer NOT NULL CHECK(credits>0),
 delivered_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE comptoir_consignment (
 id uuid PRIMARY KEY,
 owner uuid NOT NULL REFERENCES people(id),
 shop uuid NOT NULL REFERENCES comptoir_shops(id),
 item uuid NOT NULL REFERENCES possessions(id),
 units integer NOT NULL CHECK(units BETWEEN 1 AND 1000),
 total_price integer NOT NULL CHECK(total_price BETWEEN 1 AND 1000000),
 commission_bps integer NOT NULL CHECK(commission_bps BETWEEN 0 AND 10000),
 expires_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','active','sold','cancelled','expired')),
 buyer uuid REFERENCES people(id),
 received uuid REFERENCES possessions(id),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK((state='sold')=(buyer IS NOT NULL AND received IS NOT NULL)),
 FOREIGN KEY(id,item) REFERENCES possession_reservations(ref,item)
);
CREATE TABLE comptoir_knowledge_offers (
 id uuid PRIMARY KEY,
 teacher uuid NOT NULL REFERENCES people(id),
 student uuid NOT NULL REFERENCES people(id),
 recipe uuid NOT NULL,
 edition integer NOT NULL,
 price integer NOT NULL CHECK(price BETWEEN 0 AND 1000000),
 state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','accepted','refused','cancelled','expired')),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 FOREIGN KEY(recipe,edition) REFERENCES comptoir_v60_terms(recipe,edition),
 CHECK(teacher<>student)
);
CREATE TABLE comptoir_gazette (
 id uuid PRIMARY KEY,
 author uuid NOT NULL REFERENCES people(id),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 120),
 body text NOT NULL CHECK(length(btrim(body)) BETWEEN 1 AND 1500),
 kind text NOT NULL CHECK(kind IN ('annonce','fournisseur','enchère','découverte','financement')),
 withdrawn boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TRIGGER comptoir_supply_delivery_history BEFORE UPDATE OR DELETE ON comptoir_supply_deliveries FOR EACH ROW EXECUTE FUNCTION eco_immutable();
