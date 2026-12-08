-- V5.1: same immutable economic journal, a separate non-convertible unit.
-- The feature remains closed until the complete rules and migration are approved.
ALTER TABLE eco_moves DROP CONSTRAINT eco_moves_resource_check,
  DROP CONSTRAINT eco_moves_check1;
ALTER TABLE eco_moves ADD CONSTRAINT eco_moves_resource_check
  CHECK(resource IN ('C','V','A','N','I'));
ALTER TABLE eco_moves ADD CONSTRAINT eco_moves_depot_check
  CHECK ((resource IN ('C','I')) = (fief IS NULL));
ALTER TABLE eco_moves ADD CONSTRAINT eco_moves_aura_endpoint_check CHECK (
  resource <> 'I' OR (arrival_fief IS NULL AND
    debit ~ '^(source|personne):.+' AND credit ~ '^(puits|personne):.+')
);

CREATE TABLE aura_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  rules text NOT NULL DEFAULT 'V5.1-recette',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION prevent_aura_pa_overlap() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='aura_settings' THEN
    IF NEW.enabled AND (
      EXISTS(SELECT 1 FROM individual_module_settings WHERE module='pa' AND enabled) OR
      EXISTS(SELECT 1 FROM individual_cycle_modules m JOIN eco_cycles c ON c.number=m.cycle
        WHERE m.module='pa' AND c.state='ouvert' AND statement_timestamp()>=c.starts AND statement_timestamp()<c.ends)
    ) THEN RAISE EXCEPTION 'Fermez les PA avant de mettre en service l’Aura.'; END IF;
  ELSIF TG_TABLE_NAME='individual_module_settings' THEN
    IF NEW.module='pa' AND NEW.enabled AND EXISTS(SELECT 1 FROM aura_settings WHERE enabled)
    THEN RAISE EXCEPTION 'Les PA ne peuvent être ouverts avec l’Aura.'; END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aura_without_pa BEFORE INSERT OR UPDATE ON aura_settings
  FOR EACH ROW EXECUTE FUNCTION prevent_aura_pa_overlap();
CREATE TRIGGER pa_without_aura BEFORE INSERT OR UPDATE ON individual_module_settings
  FOR EACH ROW EXECUTE FUNCTION prevent_aura_pa_overlap();

CREATE TABLE aura_wallets (
  person uuid PRIMARY KEY REFERENCES people(id),
  closed_at timestamptz,
  close_reference text UNIQUE,
  CHECK ((closed_at IS NULL) = (close_reference IS NULL))
);
CREATE TABLE aura_reservations (
  reference text PRIMARY KEY,
  person uuid NOT NULL REFERENCES people(id),
  amount integer NOT NULL CHECK(amount>0),
  action_code text NOT NULL CHECK(action_code<>''),
  state text NOT NULL DEFAULT 'reserved' CHECK(state IN ('reserved','committed','released')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX aura_reservations_open ON aura_reservations(person) WHERE state='reserved';

CREATE TABLE aura_gifts (
  message uuid PRIMARY KEY REFERENCES political_messages(id),
  sender uuid NOT NULL REFERENCES people(id),
  recipient uuid NOT NULL REFERENCES people(id),
  amount integer NOT NULL CHECK(amount>0),
  state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','accepted','refused','cancelled')),
  decided_at timestamptz,
  CHECK(sender<>recipient)
);

CREATE OR REPLACE VIEW eco_reserves AS SELECT owner,fief,resource,sum(quantity)::bigint AS reserved FROM (
  SELECT seller AS owner,fief,resource,quantity FROM eco_offers o JOIN eco_cycles c ON c.number=o.cycle
    WHERE o.state='ouverte' AND c.state='ouvert' AND statement_timestamp()<c.ends
  UNION ALL SELECT 'maison:'||f.house,f.origin,l.resource,l.quantity FROM eco_freight f
    CROSS JOIN LATERAL (VALUES('V',f.v),('A',f.a),('N',f.n)) l(resource,quantity)
    WHERE f.state='préparé' AND l.quantity>0
  UNION ALL SELECT 'personne:'||person::text,NULL::text,'I',amount
    FROM aura_reservations WHERE state='reserved'
) reserved_units GROUP BY owner,fief,resource;
CREATE OR REPLACE VIEW eco_positions AS SELECT b.*,coalesce(r.reserved,0)::bigint AS reserved,
  (b.total-coalesce(r.reserved,0))::bigint AS available FROM eco_balances b
  LEFT JOIN eco_reserves r ON r.owner=b.owner AND r.fief IS NOT DISTINCT FROM b.fief AND r.resource=b.resource;

CREATE TABLE aura_snapshots (
  person uuid NOT NULL REFERENCES people(id),
  cycle integer NOT NULL REFERENCES eco_cycles(number),
  tier text NOT NULL,
  thresholds_version text NOT NULL,
  published_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(person,cycle)
);
