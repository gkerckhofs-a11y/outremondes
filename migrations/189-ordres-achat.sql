CREATE TABLE eco_buy_orders (
  id uuid PRIMARY KEY,
  cycle integer NOT NULL REFERENCES eco_cycles,
  house text NOT NULL REFERENCES houses,
  actor uuid NOT NULL REFERENCES accounts,
  fief text NOT NULL REFERENCES fiefs,
  resource text NOT NULL CHECK(resource IN ('V','A','N')),
  quantity integer NOT NULL CHECK(quantity>0),
  price integer NOT NULL CHECK(price>0),
  created_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL DEFAULT 'ouvert' CHECK(state IN ('ouvert','retiré','exécuté','expiré')),
  sale uuid UNIQUE REFERENCES eco_offers,
  CHECK((state='exécuté')=(sale IS NOT NULL))
);
CREATE INDEX eco_buy_book ON eco_buy_orders(cycle,state,fief);

-- Même mécanisme de réservation que les offres, y compris si le gel est tardif.
CREATE OR REPLACE VIEW eco_reserves AS SELECT owner,fief,resource,sum(quantity)::bigint AS reserved FROM (
  SELECT seller AS owner,fief,resource,quantity FROM eco_offers o JOIN eco_cycles c ON c.number=o.cycle
    WHERE o.state='ouverte' AND c.state='ouvert' AND statement_timestamp()<c.ends
  UNION ALL SELECT 'maison:'||f.house,f.origin,l.resource,l.quantity FROM eco_freight f
    CROSS JOIN LATERAL (VALUES('V',f.v),('A',f.a),('N',f.n)) l(resource,quantity)
    WHERE f.state='préparé' AND l.quantity>0
  UNION ALL SELECT 'personne:'||person::text,NULL::text,'I',amount
    FROM aura_reservations WHERE state='reserved'
  UNION ALL SELECT 'maison:'||b.house,NULL::text,'C',b.price
    FROM eco_buy_orders b JOIN eco_cycles c ON c.number=b.cycle
    WHERE b.state='ouvert' AND c.state='ouvert' AND statement_timestamp()<c.ends
) reserved_units GROUP BY owner,fief,resource;
