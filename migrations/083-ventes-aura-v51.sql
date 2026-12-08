CREATE TABLE aura_sales_v51 (
  id uuid PRIMARY KEY,
  seller uuid NOT NULL REFERENCES people(id),
  buyer uuid NOT NULL REFERENCES people(id),
  cycle int NOT NULL REFERENCES eco_cycles(number),
  points int NOT NULL CHECK(points BETWEEN 1 AND 1000000),
  price int NOT NULL CHECK(price BETWEEN 1 AND 1000000),
  state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','accepted','refused','cancelled','expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  CHECK(seller<>buyer),
  CHECK((state='offered')=(decided_at IS NULL))
);
CREATE INDEX aura_sales_seller_v51 ON aura_sales_v51(seller,cycle);
CREATE INDEX aura_sales_buyer_v51 ON aura_sales_v51(buyer,cycle);

CREATE FUNCTION guard_open_aura_sale_v51() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.closed_at IS NOT NULL AND EXISTS(
    SELECT 1 FROM aura_sales_v51 s WHERE s.state='offered' AND (s.seller=NEW.person OR s.buyer=NEW.person)
  ) THEN
    RAISE EXCEPTION 'Une offre de vente d’Aura reste ouverte.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER aura_open_sale_closure_v51 BEFORE INSERT OR UPDATE OF closed_at ON aura_wallets
  FOR EACH ROW EXECUTE FUNCTION guard_open_aura_sale_v51();
