-- Single source for the remote read-only audit and the check inside the cutover lock.
WITH plan AS (
  SELECT * FROM jsonb_to_recordset(($1::jsonb)->'points')
    AS p(id text,origin text,s text,kind text,x real,y real)
), ch AS (SELECT id FROM plan WHERE origin<>s),
checks AS (
 SELECT 'campagne' AS domaine, count(*) AS n FROM (SELECT 1) v WHERE
   NOT EXISTS (SELECT FROM campaign WHERE kind='test')
   OR NOT EXISTS (SELECT FROM atlas_visibility_settings_v51 WHERE enabled)
   OR (SELECT count(*) FROM fiefs)<>145 OR (SELECT count(*) FROM plan)<>145
   OR (SELECT count(DISTINCT id) FROM plan)<>145
   OR (SELECT count(*) FROM ch)<>80
   OR (SELECT count(*) FROM plan WHERE kind='expansion' AND origin<>s)<>11
 UNION ALL SELECT 'registre',count(*) FROM plan p LEFT JOIN fiefs f USING(id)
   LEFT JOIN atlas_frontiers_v51 r ON r.fief=p.id
   WHERE f.id IS NULL OR f.system_name<>p.origin OR atlas_visible_v51(p.id)<>(p.kind<>'secret')
     OR (p.kind IN ('Histoire','accueil') AND p.s<>p.origin)
     OR r.purpose IS DISTINCT FROM CASE WHEN p.kind IN ('accueil','expansion') THEN p.kind END
 UNION ALL SELECT 'titres',count(*) FROM fiefs WHERE id IN (SELECT id FROM ch)
   AND (holder IS NOT NULL OR controller IS NOT NULL OR ancestral IS NOT NULL OR reserved_for IS NOT NULL)
 UNION ALL SELECT 'voyages',count(*) FROM civil_journeys
   WHERE state='en cours' OR (state='devis' AND quote_expires_at>now())
 UNION ALL SELECT 'ordres',count(*) FROM war_orders o JOIN eco_cycles c ON c.number=o.cycle WHERE c.state<>'publié'
 UNION ALL SELECT 'brouillons',count(*) FROM war_order_drafts d JOIN eco_cycles c ON c.number=d.cycle WHERE c.state<>'publié'
 UNION ALL SELECT 'passages',count(*) FROM war_passages p JOIN eco_cycles c ON c.number=p.cycle WHERE p.active AND c.state<>'publié'
 UNION ALL SELECT 'clôture',count(*) FROM eco_cycles WHERE state NOT IN ('publié','ouvert')
 UNION ALL SELECT 'localisations',count(*) FROM secrets_localizations l JOIN secrets_destinations d ON d.id=l.destination WHERE d.world IN (SELECT id FROM ch)
 UNION ALL SELECT 'indices',count(*) FROM secrets_index_versions v
   JOIN secrets_mystery_indices mi USING(clue,version) JOIN secrets_mysteries m ON m.id=mi.mystery
   JOIN secrets_destinations d ON d.id=m.destination JOIN plan p ON p.id=d.world
   WHERE p.origin<>p.s AND concat_ws(' ',v.body,v.analysis,v.fallback,v.title,m.solution,m.links,m.adventure) ILIKE '%'||p.origin||'%'
 UNION ALL SELECT 'eco_balances' AS domaine,count(*) AS n FROM eco_balances where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'eco_buildings' AS domaine,count(*) AS n FROM eco_buildings where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'eco_freight' AS domaine,count(*) AS n FROM eco_freight where origin IN (SELECT id FROM ch) or destination IN (SELECT id FROM ch)
 UNION ALL SELECT 'eco_offers' AS domaine,count(*) AS n FROM eco_offers where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'eco_positions' AS domaine,count(*) AS n FROM eco_positions where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'eco_projects' AS domaine,count(*) AS n FROM eco_projects where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'eco_reserves' AS domaine,count(*) AS n FROM eco_reserves where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'eco_world_records' AS domaine,count(*) AS n FROM eco_world_records where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'exploration_sites' AS domaine,count(*) AS n FROM exploration_sites where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'fiscal_assessments' AS domaine,count(*) AS n FROM fiscal_assessments where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'frontier_charters_v51' AS domaine,count(*) AS n FROM frontier_charters_v51 where world IN (SELECT id FROM ch)
 UNION ALL SELECT 'frontier_colonies_v51' AS domaine,count(*) AS n FROM frontier_colonies_v51 where world IN (SELECT id FROM ch) or depot IN (SELECT id FROM ch)
 UNION ALL SELECT 'frontier_defences_v51' AS domaine,count(*) AS n FROM frontier_defences_v51 where world IN (SELECT id FROM ch)
 UNION ALL SELECT 'house_assistance' AS domaine,count(*) AS n FROM house_assistance where origin IN (SELECT id FROM ch) or destination IN (SELECT id FROM ch)
 UNION ALL SELECT 'individual_expeditions' AS domaine,count(*) AS n FROM individual_expeditions where world IN (SELECT id FROM ch)
 UNION ALL SELECT 'pro_communions' AS domaine,count(*) AS n FROM pro_communions where depot IN (SELECT id FROM ch)
 UNION ALL SELECT 'pro_facilities' AS domaine,count(*) AS n FROM pro_facilities where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'pro_studies' AS domaine,count(*) AS n FROM pro_studies where depot IN (SELECT id FROM ch)
 UNION ALL SELECT 'reception_draws' AS domaine,count(*) AS n FROM reception_draws where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'reception_register' AS domaine,count(*) AS n FROM reception_register where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'war_blockades' AS domaine,count(*) AS n FROM war_blockades where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'war_groups' AS domaine,count(*) AS n FROM war_groups where place IN (SELECT id FROM ch) or depot IN (SELECT id FROM ch)
 UNION ALL SELECT 'war_intelligence' AS domaine,count(*) AS n FROM war_intelligence where location IN (SELECT id FROM ch)
 UNION ALL SELECT 'war_passages' AS domaine,count(*) AS n FROM war_passages where depot IN (SELECT id FROM ch)
 UNION ALL SELECT 'war_sites' AS domaine,count(*) AS n FROM war_sites where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'world_editions' AS domaine,count(*) AS n FROM world_editions where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'world_reservations' AS domaine,count(*) AS n FROM world_reservations where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'collective_claims_v51' AS domaine,count(*) AS n FROM collective_claims_v51 where world IN (SELECT id FROM ch)
 UNION ALL SELECT 'collective_discoveries_v51' AS domaine,count(*) AS n FROM collective_discoveries_v51 where world IN (SELECT id FROM ch)
 UNION ALL SELECT 'collective_funding_v51' AS domaine,count(*) AS n FROM collective_funding_v51 where fief IN (SELECT id FROM ch)
 UNION ALL SELECT 'collective_missions_v51' AS domaine,count(*) AS n FROM collective_missions_v51 where world IN (SELECT id FROM ch)
 UNION ALL SELECT 'civil_locations' AS domaine,count(*) AS n FROM civil_locations where world IN (SELECT id FROM ch) or initial_world IN (SELECT id FROM ch)
 UNION ALL SELECT 'comptoir_shops' AS domaine,count(*) AS n FROM comptoir_shops where world IN (SELECT id FROM ch)
 UNION ALL SELECT 'aura_sales_v51' AS domaine,count(*) AS n FROM aura_sales_v51 where depot IN (SELECT id FROM ch)
 UNION ALL SELECT 'assistance_passages' AS domaine,count(*) AS n FROM assistance_passages where depot IN (SELECT id FROM ch)
 UNION ALL SELECT 'souffle_budget_orders_v51' AS domaine,count(*) AS n FROM souffle_budget_orders_v51 where depot IN (SELECT id FROM ch)
 UNION ALL SELECT 'souffle_donation_pledges_v51' AS domaine,count(*) AS n FROM souffle_donation_pledges_v51 where depot IN (SELECT id FROM ch)
)
SELECT domaine,n FROM checks WHERE n>0 ORDER BY 1
