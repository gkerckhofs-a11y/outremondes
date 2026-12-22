ALTER TABLE house_assistance DROP CONSTRAINT house_assistance_kind_check,
 ADD CHECK(kind IN ('don-crédits','prêt-crédits','don-matières','prêt-matières','appui','prêt-groupe','cession','vente-matières')),
 DROP CONSTRAINT house_assistance_state_check,
 ADD CHECK(state IN ('offert','refusé','retiré','signé','livré','exécuté','échu','affrété'));

ALTER TABLE eco_private_deals DROP CONSTRAINT eco_private_deals_state_check,
 ADD CHECK(state IN ('discussion','exécuté','refusé','retiré','expiré','transport','livré','rappelé')),
 DROP CONSTRAINT eco_private_deals_check2,
 ADD CHECK((state IN ('exécuté','transport','livré','rappelé'))=(seller_signature IS NOT NULL AND buyer_signature IS NOT NULL));

CREATE TABLE eco_deliveries (
 deal uuid PRIMARY KEY REFERENCES eco_private_deals,
 destination text NOT NULL REFERENCES fiefs,
 organizer text NOT NULL CHECK(organizer IN ('vendeur','acheteur')),
 payer text NOT NULL CHECK(payer IN ('vendeur','acheteur')),
 risk text NOT NULL CHECK(risk IN ('vendeur','acheteur')),
 protection smallint CHECK(protection BETWEEN 1 AND 4),
 departure text NOT NULL, arrival text NOT NULL,
 fee int NOT NULL CHECK(fee>0),
 pact uuid UNIQUE REFERENCES house_assistance,
 received int CHECK(received>=0),
 paid int CHECK(paid>=0),
 waiting text
);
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
  UNION ALL SELECT 'maison:'||CASE WHEN l.payer='vendeur' THEN d.seller ELSE d.buyer END,NULL::text,'C',l.fee
    FROM eco_deliveries l JOIN eco_private_deals d ON d.id=l.deal JOIN eco_cycles c ON c.number=d.cycle
    WHERE d.state='discussion' AND c.state='ouvert' AND statement_timestamp()<c.ends
      AND CASE WHEN l.payer='vendeur' THEN d.seller_signature ELSE d.buyer_signature END IS NOT NULL
) reserved_units GROUP BY owner,fief,resource;
