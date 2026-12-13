-- Additive. No objects, credits, stock, or recipes are created by migration.
CREATE TABLE comptoir_v60_refs (
 number integer PRIMARY KEY CHECK(number BETWEEN 1 AND 50),
 model uuid NOT NULL UNIQUE,
 version integer NOT NULL,
 price integer NOT NULL CHECK(price BETWEEN 1 AND 1000000),
 stock integer NOT NULL DEFAULT 0 CHECK(stock BETWEEN 0 AND 1000000),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 selling boolean NOT NULL DEFAULT false,
 FOREIGN KEY(model,version) REFERENCES possession_model_versions(model,version),
 CHECK(number NOT IN (6,26,27,50) OR (stock=0 AND NOT selling))
);
CREATE TABLE comptoir_v60_terms (
 recipe uuid NOT NULL,
 edition integer NOT NULL,
 aura_cost integer NOT NULL CHECK(aura_cost BETWEEN 1 AND 100),
 output_units integer NOT NULL CHECK(output_units BETWEEN 1 AND 100),
 starter boolean NOT NULL DEFAULT false,
 PRIMARY KEY(recipe,edition),
 FOREIGN KEY(recipe,edition) REFERENCES craft_recipes(id,edition)
);
CREATE TABLE comptoir_v60_starters (
 person uuid NOT NULL REFERENCES people(id),
 recipe uuid NOT NULL,
 edition integer NOT NULL,
 claimed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(person,recipe,edition),
 FOREIGN KEY(recipe,edition) REFERENCES comptoir_v60_terms(recipe,edition)
);
CREATE TABLE comptoir_v60_receipts (
 id uuid PRIMARY KEY,
 buyer uuid NOT NULL REFERENCES people(id),
 account uuid NOT NULL REFERENCES accounts(id),
 reference integer NOT NULL REFERENCES comptoir_v60_refs(number),
 version integer NOT NULL,
 unit_price integer NOT NULL CHECK(unit_price>0),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 1000),
 revision integer NOT NULL CHECK(revision>0),
 items uuid[] NOT NULL CHECK(cardinality(items)>0),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE comptoir_v60_stock_events (
 id uuid PRIMARY KEY,
 reference integer NOT NULL REFERENCES comptoir_v60_refs(number),
 actor uuid NOT NULL REFERENCES accounts(id),
 previous_stock integer NOT NULL CHECK(previous_stock>=0),
 new_stock integer NOT NULL CHECK(new_stock>=0),
 price integer NOT NULL CHECK(price>0),
 selling boolean NOT NULL,
 revision integer NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason))>=3),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE comptoir_v60_consumptions (
 id uuid PRIMARY KEY,
 person uuid NOT NULL REFERENCES people(id),
 item uuid NOT NULL REFERENCES possessions(id),
 before_hp integer NOT NULL CHECK(before_hp BETWEEN 1 AND 2),
 after_hp integer NOT NULL CHECK(after_hp BETWEEN 2 AND 3 AND after_hp>before_hp),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
-- Keep a fixed founding register, but do not grant any ring automatically.
CREATE TABLE comptoir_v60_rings (
 slot integer PRIMARY KEY CHECK(slot BETWEEN 1 AND 3),
 channel text NOT NULL UNIQUE CHECK(channel IN ('vente exceptionnelle','succession','découverte')),
 item uuid UNIQUE REFERENCES possessions(id)
);
-- Empty until the explicit Régie import; restoration of a fresh database stays possible.

CREATE TRIGGER comptoir_receipt_history BEFORE UPDATE OR DELETE ON comptoir_v60_receipts FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TRIGGER comptoir_stock_history BEFORE UPDATE OR DELETE ON comptoir_v60_stock_events FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TRIGGER comptoir_consumption_history BEFORE UPDATE OR DELETE ON comptoir_v60_consumptions FOR EACH ROW EXECUTE FUNCTION eco_immutable();
