CREATE TABLE eco_private_deals (
 id uuid PRIMARY KEY,
 cycle integer NOT NULL REFERENCES eco_cycles,
 seller text NOT NULL REFERENCES houses,
 buyer text NOT NULL REFERENCES houses,
 proposer text NOT NULL REFERENCES houses,
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 fief text NOT NULL REFERENCES fiefs,
 resource text NOT NULL CHECK(resource IN ('V','A','N')),
 quantity integer NOT NULL CHECK(quantity>0),
 price integer NOT NULL CHECK(price>0),
 note text NOT NULL,
 seller_signature uuid REFERENCES accounts,
 buyer_signature uuid REFERENCES accounts,
 state text NOT NULL DEFAULT 'discussion' CHECK(state IN ('discussion','exécuté','refusé','retiré','expiré')),
 sale uuid UNIQUE REFERENCES eco_offers,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(seller<>buyer AND proposer IN (seller,buyer)),
 CHECK((state='exécuté')=(sale IS NOT NULL)),
 CHECK((state='exécuté')=(seller_signature IS NOT NULL AND buyer_signature IS NOT NULL)),
 CHECK(seller_signature IS DISTINCT FROM buyer_signature OR seller_signature IS NULL)
);
CREATE INDEX private_seller ON eco_private_deals(seller,cycle);
CREATE INDEX private_buyer ON eco_private_deals(buyer,cycle);
CREATE TABLE eco_private_history (
 deal uuid NOT NULL REFERENCES eco_private_deals,
 step integer NOT NULL,
 actor uuid REFERENCES accounts,
 event text NOT NULL,
 record jsonb NOT NULL,
 PRIMARY KEY(deal,step)
);

-- Une seule partie a signé tant que la vente n'est pas réglée.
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
  UNION ALL SELECT 'maison:'||d.seller,d.fief,d.resource,d.quantity
    FROM eco_private_deals d JOIN eco_cycles c ON c.number=d.cycle
    WHERE d.state='discussion' AND d.seller_signature IS NOT NULL AND c.state='ouvert' AND statement_timestamp()<c.ends
  UNION ALL SELECT 'maison:'||d.buyer,NULL::text,'C',d.price
    FROM eco_private_deals d JOIN eco_cycles c ON c.number=d.cycle
    WHERE d.state='discussion' AND d.buyer_signature IS NOT NULL AND c.state='ouvert' AND statement_timestamp()<c.ends
) reserved_units GROUP BY owner,fief,resource;
