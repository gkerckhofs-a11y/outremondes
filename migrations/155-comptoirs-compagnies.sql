-- Existing personal objects remain in the canonical possession registry.
-- A full lot is locked by a permanent reserve while its collective ownership is registered.
-- The old owner column identifies its technical custodian, not a right to spend the lot.
ALTER TABLE comptoir_companies DROP CONSTRAINT comptoir_companies_state_check,
 ADD CONSTRAINT comptoir_companies_state_check CHECK(state IN ('draft','active','cancelled','dissolved'));
ALTER TABLE comptoir_company_votes DROP CONSTRAINT comptoir_company_votes_kind_check,
 DROP CONSTRAINT comptoir_company_votes_check,
 ADD CONSTRAINT comptoir_company_votes_kind_check CHECK(kind IN ('distribution','mandat','dissolution')),
 ADD CONSTRAINT comptoir_company_votes_terms_check CHECK(
 (kind='distribution' AND amount>0 AND nominee IS NULL AND role IS NULL) OR
 (kind='mandat' AND amount=0 AND nominee IS NOT NULL AND role IS NOT NULL) OR
 (kind='dissolution' AND amount=0 AND nominee IS NULL AND role IS NULL));
CREATE TABLE comptoir_company_acquisitions (
 id uuid PRIMARY KEY,
 company uuid NOT NULL REFERENCES comptoir_companies(id),
 seller uuid NOT NULL REFERENCES people(id),
 item uuid NOT NULL REFERENCES possessions(id),
 units integer NOT NULL CHECK(units BETWEEN 1 AND 1000000),
 price integer NOT NULL CHECK(price BETWEEN 1 AND 1000000),
 state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','accepted','cancelled','expired')),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 FOREIGN KEY(id,item) REFERENCES possession_reservations(ref,item)
);
CREATE TABLE comptoir_company_assets (
 id uuid PRIMARY KEY,
 company uuid NOT NULL REFERENCES comptoir_companies(id),
 item uuid NOT NULL REFERENCES possessions(id),
 custodian uuid NOT NULL REFERENCES people(id),
 units integer NOT NULL CHECK(units BETWEEN 1 AND 1000000),
 acquisition_price integer NOT NULL CHECK(acquisition_price BETWEEN 0 AND 1000000),
 state text NOT NULL DEFAULT 'held' CHECK(state IN ('held','listed','sold')),
 price integer CHECK(price BETWEEN 1 AND 1000000),
 listed_by uuid REFERENCES people(id),
 buyer uuid REFERENCES people(id),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 acquired_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 sold_at timestamptz,
 CHECK((state IN ('listed','sold'))=(price IS NOT NULL AND listed_by IS NOT NULL)),
 CHECK((state='sold')=(buyer IS NOT NULL AND sold_at IS NOT NULL)),
 FOREIGN KEY(id,item) REFERENCES possession_reservations(ref,item)
);
CREATE UNIQUE INDEX comptoir_company_asset_live ON comptoir_company_assets(item) WHERE state IN ('held','listed');
CREATE TABLE comptoir_company_asset_events (
 id uuid PRIMARY KEY,
 asset uuid NOT NULL REFERENCES comptoir_company_assets(id),
 actor uuid NOT NULL REFERENCES accounts(id),
 kind text NOT NULL CHECK(kind IN ('apport','achat','mise-en-vente','retrait','vente')),
 price integer CHECK(price>=0),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TRIGGER comptoir_company_asset_event_history BEFORE UPDATE OR DELETE ON comptoir_company_asset_events
 FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TABLE comptoir_share_offers (
 id uuid PRIMARY KEY,
 company uuid NOT NULL REFERENCES comptoir_companies(id),
 seller uuid NOT NULL REFERENCES people(id),
 buyer uuid NOT NULL REFERENCES people(id),
 shares integer NOT NULL CHECK(shares BETWEEN 1 AND 10000),
 price integer NOT NULL CHECK(price BETWEEN 0 AND 1000000),
 company_revision integer NOT NULL CHECK(company_revision>0),
 state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','accepted','refused','cancelled','expired')),
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK(seller<>buyer)
);
CREATE UNIQUE INDEX comptoir_share_one_offer ON comptoir_share_offers(company,seller) WHERE state='offered';
-- On insertion, collective title can only be registered against a whole lot in
-- custody. No ordinary legacy path can modify its lot or release its hold.
CREATE FUNCTION comptoir_company_asset_validate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.state IN ('held','listed') AND NOT EXISTS(
  SELECT 1 FROM possessions p JOIN possession_reservations r ON r.item=p.id AND r.ref=NEW.id
   JOIN comptoir_companies c ON c.id=NEW.company
  WHERE p.id=NEW.item AND p.owner=NEW.custodian AND p.status='active' AND p.identified
   AND p.quantity=NEW.units AND r.owner=NEW.custodian AND r.quantity=NEW.units AND r.state='active'
   AND c.state='active'
 ) THEN RAISE EXCEPTION 'Le lot collectif doit être entièrement réservé et inscrit.'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER comptoir_company_asset_validate BEFORE INSERT OR UPDATE ON comptoir_company_assets
 FOR EACH ROW EXECUTE FUNCTION comptoir_company_asset_validate();
CREATE FUNCTION comptoir_company_lot_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM comptoir_company_assets a WHERE a.item=OLD.id AND a.state IN ('held','listed'))
 THEN RAISE EXCEPTION 'Cette possession appartient à une compagnie et ne peut pas être modifiée individuellement.'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER comptoir_company_lot_guard BEFORE UPDATE ON possessions
 FOR EACH ROW EXECUTE FUNCTION comptoir_company_lot_guard();
CREATE FUNCTION comptoir_company_hold_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM comptoir_company_assets a WHERE a.id=OLD.ref AND a.item=OLD.item AND a.state IN ('held','listed'))
 THEN RAISE EXCEPTION 'Le lot collectif ne peut pas être libéré individuellement.'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER comptoir_company_hold_guard BEFORE UPDATE ON possession_reservations
 FOR EACH ROW EXECUTE FUNCTION comptoir_company_hold_guard();
