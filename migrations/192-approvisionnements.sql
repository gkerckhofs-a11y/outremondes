-- La première vente est le contrat privé signé. Les suivantes référencent
-- les ventes au dépôt ou les convois issus des mêmes conditions.
CREATE TABLE eco_supply_plans (
  contract uuid PRIMARY KEY REFERENCES eco_private_deals,
  cycles integer NOT NULL CHECK(cycles BETWEEN 2 AND 12),
  seller_stop boolean NOT NULL DEFAULT false,
  buyer_stop boolean NOT NULL DEFAULT false
);
CREATE TABLE eco_supply_dues (
  contract uuid REFERENCES eco_supply_plans,
  cycle integer NOT NULL CHECK(cycle>0),
  reference uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  operation uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  deal uuid UNIQUE REFERENCES eco_private_deals,
  state text NOT NULL DEFAULT 'prévue' CHECK(state IN ('prévue','en attente','engagée','manquée','suspendue','annulée')),
  reason text,
  PRIMARY KEY(contract,cycle),
  CHECK((state='engagée')=(deal IS NOT NULL)),
  CHECK(deal IS NULL OR deal=reference)
);
CREATE INDEX eco_supply_due_cycle ON eco_supply_dues(cycle,state);
