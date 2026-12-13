import {one,rows,permit,requireThat,type Actor,type Db} from './db'
import {businessOpen} from './comptoirs-business'
// Each completed goods transaction is counted exactly once from its source.
// Loans, transfers of capital, reservations and refunds are not sales.
const flows=`WITH source(channel,model,units,credits,happened,cycle) AS (
 SELECT 'Comptoir impérial',r.model,x.quantity,x.quantity::bigint*x.unit_price,x.created_at,o.cycle
 FROM comptoir_v60_receipts x JOIN comptoir_v60_refs r ON r.number=x.reference
 LEFT JOIN eco_operations o ON o.id='comptoir-v60/achat/'||x.id::text
 UNION ALL
 SELECT 'Marché des joueurs',i.model,CASE WHEN t.mode='demande' THEN t.wanted_units ELSE t.units END,t.credits::bigint,t.closed_at,t.closed_cycle
 FROM possession_trades t JOIN possessions i ON i.id=CASE WHEN t.mode='demande' THEN t.sender_received_item ELSE t.received_item END
 WHERE t.state='acceptée' AND t.mode IN ('vente','demande')
 UNION ALL
 SELECT 'Contrats livrés',c.model,d.units,d.credits::bigint,d.delivered_at,d.cycle
 FROM comptoir_supply_deliveries d JOIN comptoir_supply_contracts c ON c.id=d.contract
 UNION ALL
 SELECT 'Dépôt-vente',i.model,d.units,d.total_price::bigint,o.created_at,NULL::integer
 FROM comptoir_consignment d JOIN possessions i ON i.id=d.item
 JOIN eco_operations o ON o.kind='comptoir-affaires' AND o.detail->>'deposit'=d.id::text
 WHERE d.state='sold' AND o.label='Règlement du dépôt-vente'
 UNION ALL
 SELECT CASE WHEN d.id IS NOT NULL THEN 'Contrats collectifs livrés' ELSE 'Achats collectifs' END,i.model,a.units,a.acquisition_price::bigint,a.acquired_at,d.cycle
 FROM comptoir_company_assets a JOIN possessions i ON i.id=a.item LEFT JOIN comptoir_company_deliveries d ON d.id=a.id WHERE a.acquisition_price>0
 UNION ALL
 SELECT 'Ventes collectives',i.model,a.units,a.price::bigint,a.sold_at,NULL::integer
 FROM comptoir_company_assets a JOIN possessions i ON i.id=a.item WHERE a.state='sold'
 UNION ALL
 SELECT 'Anneau exceptionnel',i.model,1,o.price::bigint,e.registered_at,NULL::integer
 FROM comptoir_ring_events e JOIN comptoir_ring_offers o ON o.id=e.offer JOIN possessions i ON i.id=e.item WHERE o.state='sold'
), sales AS (
 SELECT s.channel,s.model,s.units,s.credits,s.happened,coalesce(s.cycle,c.number) cycle FROM source s
 LEFT JOIN LATERAL(SELECT number FROM eco_cycles WHERE s.happened>=starts AND s.happened<ends ORDER BY number DESC LIMIT 1)c ON true
 WHERE s.units>0 AND s.credits>0
)`
export async function observatoryDesk(db:Db,a:Actor,cycle:number|null){
 await permit(db,a,'régie')
 requireThat(await businessOpen(db),'observatoire-ferme','Observatoire en recette.')
 const [cycles,totals,prices,production,exposures,demand,emptyStocks,harvests]=await Promise.all([
  rows<{number:number;state:string}>(db,'SELECT number,state FROM eco_cycles ORDER BY number DESC'),
  rows(db,flows+` SELECT cycle,channel,count(*)::int transactions,sum(units)::bigint units,sum(credits)::bigint credits
    FROM sales WHERE ($1::integer IS NULL OR cycle=$1) GROUP BY cycle,channel ORDER BY cycle DESC NULLS LAST,channel LIMIT 240`,[cycle]),
  rows(db,flows+` SELECT r.number,v.name,count(*)::int sales,sum(s.units)::bigint units,sum(s.credits)::bigint credits,
    round(sum(s.credits)::numeric/sum(s.units),2) average,round(min(s.credits::numeric/s.units),2) minimum,round(max(s.credits::numeric/s.units),2) maximum
    FROM sales s JOIN comptoir_v60_refs r ON r.model=s.model JOIN possession_model_versions v ON (v.model,v.version)=(r.model,r.version)
    WHERE ($1::integer IS NULL OR s.cycle=$1) GROUP BY r.number,v.name ORDER BY r.number`,[cycle]),
  rows(db,`SELECT o.cycle,r.name,count(*)::int jobs,sum(t.output_units)::bigint units,sum(t.aura_cost)::bigint aura
    FROM craft_orders o JOIN craft_recipes r ON r.id=o.recipe AND r.edition=o.edition
    JOIN comptoir_v60_terms t ON t.recipe=o.recipe AND t.edition=o.edition
    WHERE o.state='achevé' AND ($1::integer IS NULL OR o.cycle=$1)
    GROUP BY o.cycle,r.name ORDER BY o.cycle DESC,r.name LIMIT 240`,[cycle]),
  one(db,`SELECT
    ((SELECT count(*) FROM comptoir_supply_contracts WHERE state IN ('offered','active'))+(SELECT count(*) FROM comptoir_company_supply WHERE state IN ('offered','active'))) contracts,
    ((SELECT coalesce(sum((units::bigint*cycles-delivered)*unit_price),0) FROM comptoir_supply_contracts WHERE state IN ('offered','active'))+(SELECT coalesce(sum((units::bigint*cycles-delivered)*unit_price),0) FROM comptoir_company_supply WHERE state IN ('offered','active'))) committed,
    (SELECT count(*) FROM comptoir_consignment WHERE state IN ('offered','active') AND expires_at>statement_timestamp()) deposits,
    (SELECT count(*) FROM comptoir_company_assets WHERE state IN ('held','listed')) collective_lots,
    ((SELECT count(*) FROM comptoir_loans WHERE state IN ('active','defaulted'))+(SELECT count(*) FROM comptoir_company_loans WHERE state IN ('active','defaulted'))) loans,
    ((SELECT coalesce(sum(repayment::bigint-paid),0) FROM comptoir_loans WHERE state IN ('active','defaulted'))+(SELECT coalesce(sum(repayment::bigint-paid-waived),0) FROM comptoir_company_loans WHERE state IN ('active','defaulted'))) outstanding,
    ((SELECT count(*) FROM comptoir_loans WHERE state='defaulted')+(SELECT count(*) FROM comptoir_company_loans WHERE state='defaulted')) defaults,
    (SELECT count(*) FROM comptoir_knowledge_offers WHERE state='accepted') transmissions`),
  rows(db,`WITH pending AS (
    SELECT wanted_model model,wanted_units units FROM possession_trades WHERE state='ouverte' AND mode='demande' AND expires_at>statement_timestamp()
    UNION ALL SELECT model,units*cycles-delivered FROM comptoir_supply_contracts WHERE state IN ('offered','active')
    UNION ALL SELECT model,units*cycles-delivered FROM comptoir_company_supply WHERE state IN ('offered','active')
   ) SELECT r.number,v.name,sum(p.units)::bigint requested,r.stock,r.selling FROM pending p
    JOIN comptoir_v60_refs r ON r.model=p.model JOIN possession_model_versions v ON (v.model,v.version)=(r.model,r.version)
    GROUP BY r.number,v.name,r.stock,r.selling ORDER BY sum(p.units) DESC,r.number`),
  rows(db,`SELECT r.number,v.name FROM comptoir_v60_refs r JOIN possession_model_versions v ON (v.model,v.version)=(r.model,r.version)
    WHERE r.selling AND r.stock=0 ORDER BY r.number`),
  rows(db,`SELECT e.cycle,count(*)::int finds,sum(h.gross)::bigint gross,sum(h.levy)::bigint levy,sum(h.net)::bigint net
    FROM comptoir_concession_harvests h JOIN individual_expeditions e ON e.id=h.expedition
    WHERE ($1::integer IS NULL OR e.cycle=$1) GROUP BY e.cycle ORDER BY e.cycle DESC`,[cycle])
 ])
 return {cycles,totals,prices,production,exposures,demand,emptyStocks,harvests}
}
