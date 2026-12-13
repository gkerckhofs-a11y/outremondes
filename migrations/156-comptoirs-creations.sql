CREATE TABLE comptoir_mark_offers (
 id uuid PRIMARY KEY,
 item uuid NOT NULL REFERENCES possessions(id),
 maker uuid NOT NULL REFERENCES people(id),
 commissioner uuid REFERENCES people(id),
 title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 120),
 dedication text NOT NULL DEFAULT '',
 ownership_revision integer NOT NULL CHECK(ownership_revision>0),
 state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','signed','refused','cancelled','expired')),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 expires_at timestamptz NOT NULL,
 CHECK(commissioner IS NULL OR commissioner<>maker)
);
CREATE UNIQUE INDEX comptoir_mark_one_offer ON comptoir_mark_offers(item) WHERE state='offered';
CREATE TABLE comptoir_item_marks (
 item uuid PRIMARY KEY REFERENCES possessions(id),
 offer uuid UNIQUE NOT NULL REFERENCES comptoir_mark_offers(id),
 maker uuid NOT NULL REFERENCES people(id),
 commissioner uuid REFERENCES people(id),
 title text NOT NULL,
 dedication text NOT NULL,
 maker_name text NOT NULL,
 commissioner_name text,
 signed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK((commissioner IS NULL)=(commissioner_name IS NULL))
);
CREATE TRIGGER comptoir_item_mark_history BEFORE UPDATE OR DELETE ON comptoir_item_marks
 FOR EACH ROW EXECUTE FUNCTION eco_immutable();
-- Research uses a completed canonical research record, not another Aura/reward engine.
CREATE TABLE comptoir_inventions (
 id uuid PRIMARY KEY,
 research uuid NOT NULL UNIQUE REFERENCES pro_research(id),
 researcher uuid NOT NULL REFERENCES people(id),
 maker uuid NOT NULL REFERENCES people(id),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 140),
 proposal text NOT NULL CHECK(length(btrim(proposal))>=10),
 discipline text NOT NULL CHECK(discipline IN ('artisanat','alchimie')),
 state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','submitted','approved','rejected','cancelled')),
 decided_by uuid REFERENCES accounts(id),
 reason text,
 recipe uuid,
 edition integer,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 decided_at timestamptz,
 FOREIGN KEY(recipe,edition) REFERENCES craft_recipes(id,edition) MATCH FULL,
 CHECK((state='approved')=(recipe IS NOT NULL AND edition IS NOT NULL)),
 CHECK((state IN ('approved','rejected'))=(decided_by IS NOT NULL AND decided_at IS NOT NULL AND reason IS NOT NULL))
);
ALTER TABLE comptoir_v60_terms ADD COLUMN transmissible boolean NOT NULL DEFAULT true;
