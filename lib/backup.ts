import pg from 'pg'
import { ducalFiefs, ducalMigration, installReferenceWorlds } from './setup'
import { installWelcome, welcomeRecords } from './welcome-catalogue'
import { readFile } from 'node:fs/promises'
import { rows, one, requireThat } from './db'
const imageMigration = '018-illustrations-bibliotheque.sql'
const imageTables = ['library_images','edition_images'] as const
const wikiMigration = '019-wiki-signatures.sql'
const wikiTables = ['edition_coauthors', 'edition_illustrators'] as const
const isWikiTable = (table: string) => wikiTables.some((name) => name === table)
const isLibraryImage = (table: string) => imageTables.some(t => t === table)
const archiveMigration = '041-archives-de-campagne.sql'
const individualMigrations = {
  '020-economie-individuelle.sql': ['individual_module_settings', 'individual_cycle_modules'],
  '021-distributions-individuelles.sql': ['individual_distribution_delegations', 'individual_distributions', 'individual_distribution_lines', 'individual_distribution_templates'],
  '022-points-activite.sql': ['individual_pa_budgets', 'individual_pa_events'],
  '023-lettres-credit.sql': ['individual_credit_letters', 'individual_credit_funders'],
  '024-possessions-individuelles.sql': ['possession_models', 'possession_model_versions', 'possessions', 'possession_reservations', 'possession_movements'],
  '025-echanges-possessions.sql': ['possession_trades'],
  '026-qr-possessions.sql': ['possession_qr_labels'],
  '027-commandes-possessions.sql': ['pro_contract_deliveries'],
  '028-activation-possessions.sql': [],
  '029-voyages-civils.sql': ['civil_locations', 'civil_journeys'],
  '030-sites-exploration.sql': ['exploration_sites', 'exploration_site_versions', 'exploration_site_access'],
  '031-expeditions-individuelles.sql': ['individual_expeditions', 'individual_expedition_choices', 'individual_expedition_shares'],
  '032-activation-voyages-exploration.sql': [],
  '036-corsaires.sql': ['corsair_companies','corsair_commissions','corsair_draws','corsair_incidents','corsair_pledges'],
  '035-ateliers-et-soins.sql': ['craft_recipes','craft_ingredients','craft_knowledge','craft_apothecaries','craft_orders','craft_inputs','health_cases'],
  '034-operations-orbitales.sql': ['war_orbit_control','war_passages','war_transit_rights','war_blockades'],
  '033-fiscalite-feodale.sql': ['fiscal_rights','fiscal_policies','fiscal_assessments','war_upkeep_choices','war_intelligence','war_command_roll','war_glory'],
  '037-obligations-fiscales.sql': ['fiscal_imperial_terms','fiscal_tribute_terms','fiscal_tribute_receipts'],
  '038-plis-confidentiels.sql': ['war_covers','war_dispatches','war_dispatch_blocks','corsair_notices'],
  '039-calices-de-chapitre.sql': ['chapter_cup_recipes','chapter_cups'],
  '040-assistance-des-maisons.sql': ['house_assistance'],
  '042-passages-des-convois-allies.sql': ['assistance_routes','assistance_passages'],
  '043-modeles-de-scenes.sql': ['health_scenarios','health_case_sources'],
  '044-livree-rouge-ordan.sql': [],
  '046-complaintes-et-rumeurs.sql': ['complainte_catalogue','rumor_signatures','rumor_pages','premium_policies','premium_grants','individual_auctions','imperial_dispatches','operating_costs'],
  '045-illustrations-militaires.sql': ['war_illustrations'],
  [ducalMigration]: [],
  '048-dossiers-feodaux.sql': [],
  '050-commandement-maison.sql': ['war_order_drafts'],
  '051-connexion-google-regie.sql': [],
  '049-dynasties-casting.sql': ['dynasty_batches','dynasty_roles','dynasty_briefings','dynasty_court_relations','casting_requests'],
  '052-aura-v51.sql': ['aura_settings','aura_wallets','aura_reservations','aura_gifts','aura_snapshots'],
  '053-aura-rencontres-v51.sql': ['aura_meeting_rules','aura_meeting_seals','aura_meeting_claims'],
  '054-aura-scrutins-v51.sql': ['aura_poll_policies','aura_ballots','aura_ballot_mises'],
  '055-aura-rayonnement-v51.sql': ['aura_radiance_policies','aura_radiance_batches'],
  '056-aura-bareme-valide-v51.sql': [],
  '057-aura-cloture-garde-v51.sql': [],
  '058-aura-bulletins-survivants-v51.sql': [],
  '059-aura-deces-reconnu-v51.sql': ['aura_death_requests','aura_death_recognitions'],
  '060-aura-gardes-modules-pa-v51.sql': [],
  '061-aura-ateliers-ordinaires-v51.sql': [],
  '062-aura-professions-gardes-v51.sql': [],
  '063-aura-explorations-personnelles-v51.sql': [],
  '064-aura-renseignement-essai-v51.sql': ['aura_action_policies'],
  '065-atlas-filtre-v51.sql': ['atlas_visibility_settings_v51','atlas_visibility_v51'],
  '066-expeditions-collectives-v51.sql': ['collective_expeditions_v51','collective_crew_v51'],
  '067-expeditions-releve-v51.sql': [],
  '068-expeditions-partage-v51.sql': ['collective_reward_shares_v51'],
  '069-expeditions-budget-v51.sql': ['collective_funding_v51'],
  '070-expeditions-missions-v51.sql': ['collective_missions_v51','collective_contributions_v51','collective_log_v51'],
  '071-expeditions-pauses-v51.sql': ['collective_pauses_v51'],
  '072-expeditions-remplacements-v51.sql': ['collective_replacements_v51','collective_replacement_shares_v51'],
  '073-expeditions-decouvertes-v51.sql': ['collective_discoveries_v51'],
  '074-charges-du-souffle-v51.sql': ['souffle_offices_v51'],
  '075-scrutins-du-souffle-v51.sql': ['souffle_polls_v51','souffle_voters_v51','souffle_candidates_v51','souffle_vote_stakes_v51','souffle_assents_v51'],
  '076-actes-du-souffle-v51.sql': ['souffle_acts_v51'],
  '077-directions-du-souffle-v51.sql': [],
  '078-ordinations-du-souffle-v51.sql': ['souffle_ordinations_v51'],
  '079-synodes-diocesains-v51.sql': [],
  '080-tresors-diocesains-v51.sql': ['souffle_treasuries_v51','souffle_budget_orders_v51'],
  '081-pactes-diocesains-v51.sql': ['souffle_donation_pledges_v51','souffle_pledge_installments_v51'],
  '082-revendications-v51.sql': ['collective_claims_v51'],
  '083-ventes-aura-v51.sql': ['aura_sales_v51'],
  '084-issues-expeditions-v51.sql': ['collective_scene_choices_v51'],
  '085-troc-aura-v51.sql': [],
  '086-repartition-frontiere-v51.sql': ['atlas_frontiers_v51'],
  '087-revendications-frontiere-v51.sql': [],
  '088-aura-ordres-offensifs-v51.sql': ['war_aura_shares_v51'],
  '089-resistance-frontiere-v51.sql': ['frontier_defences_v51'],
  '090-installations-frontiere-v51.sql': ['frontier_charters_v51','frontier_colonies_v51'],
  '091-chantier-embarque-v51.sql': [],
  '092-chartes-des-mondes-decouverts-v51.sql': [],
  '093-renouvellement-revendications-v51.sql': [],
  '094-aura-parution-complaintes-v51.sql': ['edition_aura_funding_v51'],
  '095-aura-sujet-complainte-v51.sql': [],
  '096-aura-recherches-documentaires-v51.sql': ['research_aura_funding_v51'],
  '097-aura-oeuvres-de-prestige-v51.sql': ['art_aura_funding_v51'],
  '098-aura-analyses-approfondies-v51.sql': ['analysis_aura_funding_v51'],
  '099-aura-etudes-cartographiques-v51.sql': ['study_aura_funding_v51'],
  '100-aura-commandes-v51.sql': ['contract_aura_funding_v51'],
  '101-aura-services-rendus-v51.sql': [],
  '102-aura-primes-militaires-v51.sql': ['war_reward_plans_v51','war_reward_facts_v51','war_reward_awards_v51'],
  '103-aura-primes-de-fonction-v51.sql': ['official_duty_facts_v51'],
  '104-aura-realisations-majeures-v51.sql': ['major_achievement_facts_v51','major_achievement_awards_v51'],
  '105-aura-premiere-planete-v51.sql': [],
  '106-aura-passages-et-objets-v51.sql': ['collective_additional_discoveries_v51','collective_discovery_resolutions_v51'],
  '107-aura-presences-deces-v51.sql': [],
  '108-aura-qr-regie-v51.sql': ['aura_meeting_requests_v51'],
  '109-rendez-vous-rp-v51.sql': ['rp_adult_attestations_v51','rp_event_editions_v51','rp_event_interests_v51','rp_aura_grants_v51'],
  '110-acceptations-18-ans-v51.sql': ['legal_documents_v51','account_legal_acceptances_v51','account_age_reviews_v51'],
  // Les aperçus du Nexus restent éphémères. Seuls les versets conservés rejoignent la sauvegarde.
  '119-oracle-recette.sql': ['oracle_verses'],
  '120-oracle-corpus.sql': [],
  '121-oracle-revelations.sql': ['oracle_missive_verses','oracle_revelations','oracle_revelation_comments'],
  '122-oracle-budget.sql': ['oracle_budget_policies','oracle_generation_ledger'],
  '123-inscriptions-regie.sql': ['approved_registrations'],
  '124-oracle-vivant.sql': ['oracle_book_sections'],
  '125-oracle-gemini.sql': [],
  // Un ancien instantané ne doit pas réactiver une autorisation retirée entre-temps.
  '126-oracle-sanctuaire.sql': [],
  '127-journal-personnage.sql': ['character_journal'],
  '128-dossiers-des-confins.sql': ['frontier_groups'],
  '129-accueil-feodal-v54.sql': ['launch_v54','house_honours_v54','house_rank_history_v54'],
  '130-dignites-imperiales-v541.sql': ['imperial_dignities_v541'],
  // Les deux colonnes nouvelles d’invitations sont facultatives dans les sauvegardes antérieures.
  '131-reservations-casting.sql': [],
  '132-six-sceaux.sql': ['six_seal_editions','six_seal_documents'],
  '133-ballet-des-lames-v55.sql': ['fencing_grades_v55','fencing_duels_v55','fencing_realizations_v55','fencing_grade_realizations_v55','fencing_grade_reviews_v55'],
  '140-mon-nexus-v1.sql': ['nexus_gear','nexus_vitals','nexus_mission_policies','nexus_mission_consents','nexus_stases','nexus_services','nexus_payment_requests','nexus_receipts'],
  '150-comptoirs-v60.sql': ['comptoir_v60_refs','comptoir_v60_terms','comptoir_v60_starters','comptoir_v60_receipts','comptoir_v60_stock_events','comptoir_v60_consumptions','comptoir_v60_rings'],
  '151-comptoirs-affaires.sql': ['comptoir_shops','comptoir_shop_offers','comptoir_companies','comptoir_company_members','comptoir_company_votes','comptoir_company_ballots','comptoir_business_receipts'],
  '152-comptoirs-contrats.sql': ['comptoir_supply_contracts','comptoir_supply_deliveries','comptoir_consignment','comptoir_knowledge_offers','comptoir_gazette'],
  '153-comptoirs-patrimoine.sql': ['comptoir_concessions','comptoir_loans','comptoir_loan_payments','comptoir_testaments','comptoir_estates','comptoir_estate_acceptances','comptoir_estate_settlements'],
  '154-comptoirs-exceptionnels.sql': ['comptoir_ring_offers','comptoir_ring_events','comptoir_site_drafts'],
  '155-comptoirs-compagnies.sql': ['comptoir_company_acquisitions','comptoir_company_assets','comptoir_company_asset_events','comptoir_share_offers'],
  '156-comptoirs-creations.sql': ['comptoir_mark_offers','comptoir_item_marks','comptoir_inventions'],
  '157-comptoirs-concessions.sql': ['comptoir_concession_harvests'],
  '158-comptoirs-financement-collectif.sql': ['comptoir_company_supply','comptoir_company_deliveries','comptoir_company_loans','comptoir_company_loan_payments'],
  '159-comptoirs-arbitrages.sql': ['comptoir_disputes','comptoir_dispute_decisions'],
  '160-secrets-v61.sql': ['secrets_destinations','secrets_mysteries','secrets_indices','secrets_index_versions','secrets_mystery_indices','secrets_objects','secrets_object_indices','secrets_shops','secrets_arrivals','secrets_lots','secrets_issuances','secrets_notes','secrets_localizations','secrets_attempts','secrets_receipts','secrets_expedition_requests'],
  '161-secrets-recherches.sql': ['secrets_note_offers','secrets_circles','secrets_circle_members','secrets_circle_documents','secrets_gazette','secrets_alternative_grants'],
  '162-marches.sql': ['marches_systems','marches_places','marches_links'],
  '163-actes-intendance-v64.sql': ['house_act_drafts_v64','house_act_history_v64'],
  '164-actes-budget-commerce-diplomatie-v64.sql': [],
  '165-bureaux-diplomates-passeurs.sql': ['diplomatic_credentials_v64','passage_notices_v64'],
  '166-ceremonials-v64.sql': ['ceremony_plans_v64','ceremony_plan_history_v64','court_customs_v64','court_custom_history_v64'],
  '167-precepteur.sql': ['player_guide_marks'],
  '168-casting-accord.sql': [],
  '169-adresses-commerciales.sql': ['comptoir_addresses'],
  '175-secours.sql': ['relief_calls','relief_deliveries'],
  '176-soutiens.sql': ['relief_support','relief_volunteers','relief_medals'],
  '177-honneurs.sql': ['imperial_honours'],
  '178-destinees.sql': ['story_domains','story_cases','story_team','story_events','story_clues','story_finds'],
  '179-institutions.sql': ['institution_admins','institution_members'],
  '180-activation.sql': ['activation_due'],
  '181-vie-institutions.sql': ['institution_requests','institution_records'],
  '182-vie-maison.sql': ['house_board'],
  '183-premiers-pas.sql': ['player_drafts','recruitment_mail'],
  '184-nexus-inbox.sql': ['nexus_reads','nexus_follows','nexus_digest'],
  '185-notification-targets.sql': [],
  '186-sans-maison.sql': [],
  '189-ordres-achat.sql': ['eco_buy_orders'],
  '190-contrats-maisons.sql': ['eco_private_deals','eco_private_history'],
  '191-livraison-commerciale.sql': ['eco_deliveries'],
  '192-approvisionnements.sql': ['eco_supply_plans','eco_supply_dues'],
  '193-identite-formations.sql': ['war_recruitments','war_recruitment_units'],
  '194-fonctions-maison.sql': [],
  '195-affaires-maison.sql': [],
  '196-protection-joueurs.sql': ['account_erasure_cases','rumor_blocks','content_author_blocks'],
  '174-veille.sql': ['college_watch','college_visits','college_orders','college_passes'],
  '173-officine.sql': ['college_stock','college_doses','college_reports','college_oaths','college_votes','college_chairs'],
  '172-college.sql': ['college_surveys'],
  '171-rancons.sql': ['ransom_sales','ransom_settings'],
  '170-vie-planetaire.sql': ['local_covers','local_inns','local_guests','local_posts'],
  '111-conventions-matrimoniales.sql': [],
  '112-atelier-lignages.sql': ['lineage_trails','lineage_orders','lineage_invitations','lineage_contributions'],
  '113-rectifications-lignages-612.sql': ['dynasty_name_consents_612','dynasty_name_corrections_612'],
  '114-duchesses-612.sql': [],
  '115-concubinage.sql': [],
  '116-nominations-imperiales.sql': ['imperial_appointments'],
  '117-commissaires-imperiaux.sql': ['imperial_commissions','imperial_commission_opinions','imperial_commission_reviews'],
  '118-delegations-et-garde-imperiales.sql': ['imperial_fiscal_delegations','imperial_fiscal_findings','imperial_guard_authorizations','imperial_guard_postings'],
} as const
const individualTableMigrations = new Map<string, string>(
  Object.entries(individualMigrations).flatMap(([name, list]) => list.map(table => [table, name] as const)),
)
const individualTableAvailable = (table: string, schema: string[]) => {
  const required = individualTableMigrations.get(table)
  return !required || schema.includes(required)
}
const extension = [
  'reception_register',
  'founding_designs',
  'reception_policies',
  'reception_passages',
  'reception_draws',
  'world_editions',
  'family_cases',
  'family_history',
  'ancestor_proposals',
] as const
const atlasTables = [
  'welcome_worlds',
  'atlas_reviews',
  'world_reservations',
  'welcome_waitlist',
  'founding_places',
  'welcome_settings',
  'official_name_history',
] as const
const pilotMigration='017-observation-pilote.sql'
const pilotTables=['pilot_sessions','pilot_houses','pilot_readings','pilot_reviews'] as const
const isPilot=(t:string)=>pilotTables.some(p=>p===t)
const passMigration='016-pass-de-maison.sql'
const passTables=['eco_published_reports','pass_control','pass_decisions','pass_ballots','pass_orders','pass_periods','pass_receipts','pass_receipt_conflicts','pass_modes','pass_tickets','pass_partners','pass_admin_log'] as const
const isPass=(t:string)=>passTables.some(p=>p===t)
const reviewMigration = '015-distribution-et-rectifications.sql'
const reviewTables = ['gn_roles','gn_fact_reviews'] as const
const isReview = (table: string) => reviewTables.some(t=>t===table)
const encounterMigration = '014-rencontres.sql'
const encounterTables = ['gn_events','gn_delegations','gn_guest_options','gn_programme','gn_appointments','gn_partners','gn_seats','gn_scenarios','gn_props','gn_editions','gn_shares','gn_messages','gn_incidents','gn_templates','gn_effect_plans','gn_template_events','gn_missions','gn_scene_cards','gn_treatments','gn_facts','gn_effects','gn_windows','gn_goals','gn_referees','gn_findings','gn_scores','gn_receipts'] as const
const isEncounter = (table: string) => encounterTables.some(t=>t===table)
const professionalMigration = '013-professions.sql'
const professionalTables = ['pro_mandates','pro_affiliations','pro_listings','pro_contracts','pro_lessons','pro_evidence','pro_marks','pro_grades','pro_reviews','pro_leads','pro_lead_readers','pro_studies','pro_dossier_rights','pro_dossier_sales','pro_art','pro_art_votes','pro_art_counts','pro_prestige','pro_slots','pro_seals','pro_facilities','pro_lab_users','pro_science_models','pro_research','pro_knights','pro_honors','pro_novices','pro_knight_reviews','pro_relics','pro_custody','pro_communions','pro_champions','pro_chapter_seals','pro_cells','pro_confidences','pro_private_missions','pro_distinctions','pro_cards','pro_notes','pro_card_hosts','pro_guests','pro_analyses','pro_art_guild_votes','pro_house_dossiers','pro_agenda'] as const
const isProfessional = (table: string) => professionalTables.some(t=>t===table)
const warMigration = '012-guerres-terrestres.sql'
const warTables = ['war_sites','war_caps','war_groups','war_units','war_warrants','war_commands','war_orders','war_freezes','war_reports'] as const
const isWar = (table: string) => warTables.some(t=>t===table)
const economyMigration = '011-intendance.sql'
const economyTables = ['eco_cycles','eco_modes','eco_world_records','eco_operations','eco_moves','eco_buildings','eco_projects','eco_offers','eco_freight'] as const
const isEconomy = (table: string) => economyTables.some(t=>t===table)
const politicsMigration = '010-vie-politique.sql'
const politicsTables = ['political_seats','political_texts','political_polls','political_voters','political_messages','social_receptions','social_guests','social_blocks','social_reports','political_petitions'] as const
const isPolitics = (table: string) => politicsTables.some(t=>t===table)
const atlasMigration = '008-mondes-fondateurs.sql'
const armorialMigration = '009-armorial-ducal.sql'
const migration = '007-fondation-registre.sql'
const tables = [
  'accounts',
  'media',
  'houses',
  'mandates',
  'seats',
  'applications',
  'homages',
  'people',
  'sheet_versions',
  'family',
  'fiefs',
  'acts',
  'titles',
  'grants',
  'notifications',
  'events',
  'support',
  'works',
  'editions',
  'editorial_notes',
  'canon_editions',
  'public_support',
  'lineage_declarations',
  'nobility_acts',
  'nobility_recognitions',
  ...extension,
  ...atlasTables,
  ...politicsTables,
  ...economyTables,
  ...warTables,
  ...professionalTables,
  ...encounterTables,
  ...reviewTables,
  ...passTables,
  ...pilotTables,
  ...imageTables,
  ...wikiTables,
  ...Object.values(individualMigrations).flat().filter(t=>t!=='relief_deliveries'),
  'relief_deliveries',
  // Le rôle canonique d’une invitation référence dynasty_roles depuis la migration 131.
  'invitations',
] as const
export async function snapshot(db: pg.Pool) {
  const c = await db.connect()
  try {
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const data: Record<string, unknown[]> = {}
    const migrations = (await rows(c, 'SELECT name FROM migrations ORDER BY name')).map(
      (x) => x.name,
    )
    const modern = migrations.includes('005-noblesse-v05.sql')
    const included = modern
      ? tables
      : tables.filter(
          (t) => !['lineage_declarations', 'nobility_acts', 'nobility_recognitions'].includes(t),
        )
    for (const t of included.filter(
      (t) =>
        individualTableAvailable(t, migrations) &&
        (migrations.includes(imageMigration) || !isLibraryImage(t)) &&
        (migrations.includes(wikiMigration) || !isWikiTable(t)) &&
        (migrations.includes(pilotMigration) || !isPilot(t)) &&
        (migrations.includes(passMigration) || !isPass(t)) &&
        (migrations.includes(reviewMigration) || !isReview(t)) &&
        (migrations.includes(encounterMigration) || !isEncounter(t)) &&
        (migrations.includes(professionalMigration) || !isProfessional(t)) &&
        (migrations.includes(warMigration) || !isWar(t)) &&
        (migrations.includes(economyMigration) || !isEconomy(t)) &&
        (migrations.includes(politicsMigration) || !isPolitics(t)) &&
        (migrations.includes(migration) || !extension.some((x) => x === t)) &&
        (migrations.includes(atlasMigration) || !atlasTables.some((x) => x === t)),
    ))
      data[t] = (
        await rows(c, `SELECT to_jsonb(x) AS record FROM "${t}" x ORDER BY to_jsonb(x)::text`)
      ).map((x) => x.record)
    const campaign = await one(
      c,
      modern
        ? 'SELECT kind,rules,reference_rules FROM campaign'
        : 'SELECT kind,rules FROM campaign',
    )
    await c.query('COMMIT')
    return { format: 1, campaign, migrations, data }
  } catch (e) {
    await c.query('ROLLBACK')
    throw e
  } finally {
    c.release()
  }
}
export async function restore(target: pg.Pool, copy: Awaited<ReturnType<typeof snapshot>>) {
  const c = await target.connect()
  try {
    await c.query('BEGIN')
    await c.query("SELECT pg_advisory_xact_lock(hashtext('outremondes:campaign:write'))")
    const kind = await one(c, 'SELECT kind,rules,reference_rules FROM campaign')
    requireThat(
      copy.format === 1 &&
        kind?.kind === copy.campaign?.kind &&
        kind?.rules === copy.campaign?.rules,
      'format',
      'La campagne et le format doivent correspondre.',
    )
    requireThat(kind?.kind!=='production'||process.env.OUTRECIEL_RESTORE_ERASURE_REVIEW==='confirmed',
      'effacement','Avant toute restauration de production, rapprochez le journal externe des effacements et rejouez les demandes concernées sur une copie isolée.')
    const schema = (await rows(c, 'SELECT name FROM migrations ORDER BY name')).map((x) => x.name)
    const fix = '005-noblesse-v05.sql'
    // A snapshot from the parallel pilot branch can predate the optional replay
    // columns while already containing subsequent migrations. Both columns default to null.
    const expectedSchema = copy.migrations.includes(archiveMigration)
      ? schema : schema.filter(name => name !== archiveMigration)
    const pending = expectedSchema.slice(copy.migrations.length)
    const legacy = pending.includes(fix)
    requireThat(
      JSON.stringify(expectedSchema.slice(0, copy.migrations.length)) === JSON.stringify(copy.migrations) &&
        pending.every((name) =>
          [fix, '006-identite-rp.sql', migration, atlasMigration, armorialMigration, politicsMigration, economyMigration, warMigration, professionalMigration, encounterMigration, reviewMigration, passMigration, pilotMigration, imageMigration, wikiMigration, ...Object.keys(individualMigrations)].includes(name),
        ) &&
        (legacy || kind?.reference_rules === copy.campaign?.reference_rules),
      'schéma',
      'Les migrations doivent correspondre.',
    )
    const atlas = schema.includes(atlasMigration)
    if (atlas) {
      const ids = welcomeRecords.map((p) => p.id)
      requireThat(
        !(await one(
          c,
          "SELECT 1 FROM welcome_worlds WHERE NOT(fief=ANY($1)) OR opening<>record->>'opening' OR published",
          [ids],
        )) &&
          !(await one(
            c,
            'SELECT 1 FROM reception_policies WHERE NOT(fief=ANY($1)) OR NOT viable OR NOT official',
            [ids],
          )) &&
          !(await one(
            c,
            'SELECT 1 FROM welcome_settings WHERE initial_days<>7 OR renewal_days<>7 OR review_days<>7',
          )),
        'cible_non_vide',
        'La restauration requiert une base neuve.',
      )
    }
    for (const t of tables) {
      if (!individualTableAvailable(t, schema)) continue
      if (isLibraryImage(t) && !schema.includes(imageMigration)) continue
      if (isWikiTable(t) && !schema.includes(wikiMigration)) continue
      if (isPilot(t) && !schema.includes(pilotMigration)) continue
      if (isPass(t) && !schema.includes(passMigration)) continue
      if (isReview(t) && !schema.includes(reviewMigration)) continue
      if (isEncounter(t) && !schema.includes(encounterMigration)) continue
      if (isProfessional(t) && !schema.includes(professionalMigration)) continue
      if (isWar(t) && !schema.includes(warMigration)) continue
      if (isEconomy(t) && !schema.includes(economyMigration)) continue
      if (isPolitics(t) && !schema.includes(politicsMigration)) continue
      if (t === 'political_seats') {
        requireThat(!(await one(c,'SELECT 1 FROM political_seats WHERE holder IS NOT NULL')),'cible_non_vide','La cible comporte des sièges attribués.')
        continue
      }
      if (!atlas && atlasTables.some((x) => x === t)) continue
      if (atlas && ['welcome_settings', 'welcome_worlds', 'reception_policies'].includes(t))
        continue
      if(t==='launch_v54') {
        requireThat(!(await one(c,"SELECT 1 FROM launch_v54 WHERE mode<>'legacy'")),'cible_non_vide','La cible comporte déjà une campagne V5.4 ouverte.')
        continue
      }
      if (t === 'aura_settings') {
        requireThat(!(await one(c, 'SELECT 1 FROM aura_settings WHERE enabled')),
          'cible_non_vide', 'La cible comporte déjà une configuration Aura activée.')
        continue
      }
      if (t === 'aura_meeting_rules') {
        requireThat(!(await one(c, 'SELECT 1 FROM aura_meeting_rules WHERE enabled')),
          'cible_non_vide', 'La cible comporte déjà des rencontres Aura actives.')
        continue
      }
      if (t === 'aura_action_policies') {
        requireThat(!(await one(c, 'SELECT 1 FROM aura_action_policies WHERE enabled')),
          'cible_non_vide', 'La cible comporte déjà des actions Aura actives.')
        continue
      }
      if (t === 'atlas_visibility_settings_v51') {
        requireThat(!(await one(c, 'SELECT 1 FROM atlas_visibility_settings_v51 WHERE enabled')),
          'cible_non_vide', 'La cible comporte déjà un filtre Atlas actif.')
        continue
      }
      if (t === 'houses' || t === 'fiefs') continue
      requireThat(
        !(await one(c, `SELECT 1 FROM "${t}" LIMIT 1`)),
        'cible_non_vide',
        'La restauration requiert une base neuve, migrée et sans partie.',
      )
    }
    requireThat(
      !(await one(c, "SELECT 1 FROM houses WHERE state<>'historique' OR open")) &&
        !(await one(
          c,
          `SELECT 1 FROM fiefs f LEFT JOIN jsonb_to_recordset($2::jsonb) d(id text, house text) ON f.id=d.id
           WHERE holder IS DISTINCT FROM d.house OR ancestral IS DISTINCT FROM d.house
             OR controller IS DISTINCT FROM d.house OR reserved_for IS NOT NULL OR reserved_until IS NOT NULL
             OR (kind<>'fermé' AND NOT(f.id=ANY($1) AND kind='accueil'))`,
          [atlas ? welcomeRecords.map(p => p.id) : [], JSON.stringify(schema.includes(ducalMigration)
            ? ducalFiefs : [])],
        )),
      'cible_non_vide',
      'La base cible contient une configuration de jeu.',
    )
    if (atlas) {
      await c.query('DELETE FROM welcome_worlds')
      await c.query('DELETE FROM reception_policies')
      await c.query('DELETE FROM welcome_settings')
    }
    if (copy.migrations.includes(politicsMigration)) await c.query('DELETE FROM political_seats')
    if (copy.migrations.includes('129-accueil-feodal-v54.sql')) await c.query('DELETE FROM launch_v54')
    if (copy.migrations.includes('052-aura-v51.sql')) await c.query('DELETE FROM aura_settings')
    if (schema.includes('056-aura-bareme-valide-v51.sql'))
      await c.query('DELETE FROM aura_meeting_rules')
    if (schema.includes('064-aura-renseignement-essai-v51.sql'))
      await c.query(`DELETE FROM aura_action_policies WHERE NOT $1 OR CASE code
        WHEN 'mobilisation-offensive' THEN $2 WHEN 'soutien-offensif' THEN $2 WHEN 'parution-complainte' THEN $3
        WHEN 'reconnaissance-complainte' THEN $4 ELSE true END`,
        [copy.migrations.includes('064-aura-renseignement-essai-v51.sql'),copy.migrations.includes('088-aura-ordres-offensifs-v51.sql'),
          copy.migrations.includes('094-aura-parution-complaintes-v51.sql'),copy.migrations.includes('095-aura-sujet-complainte-v51.sql')])
    if (schema.includes('065-atlas-filtre-v51.sql')) {
      await c.query('DELETE FROM atlas_visibility_v51')
      await c.query('DELETE FROM atlas_visibility_settings_v51')
    }
    await c.query('DELETE FROM fiefs')
    await c.query('DELETE FROM houses')
    for (const t of tables) {
      if (!individualTableAvailable(t, copy.migrations)) continue
      if (isLibraryImage(t) && !copy.migrations.includes(imageMigration)) continue
      if (isWikiTable(t) && !copy.migrations.includes(wikiMigration)) continue
      if (isPilot(t) && !copy.migrations.includes(pilotMigration)) continue
      if (isPass(t) && !copy.migrations.includes(passMigration)) continue
      if (isReview(t) && !copy.migrations.includes(reviewMigration)) continue
      if (isEncounter(t) && !copy.migrations.includes(encounterMigration)) continue
      if (isProfessional(t) && !copy.migrations.includes(professionalMigration)) continue
      if (isWar(t) && !copy.migrations.includes(warMigration)) continue
      if (isEconomy(t) && !copy.migrations.includes(economyMigration)) continue
      if (isPolitics(t) && !copy.migrations.includes(politicsMigration)) continue
      if ((!atlas || pending.includes(atlasMigration)) && atlasTables.some((x) => x === t)) continue
      if (pending.includes(migration) && extension.some((x) => x === t)) continue
      if (legacy && ['lineage_declarations', 'nobility_acts', 'nobility_recognitions'].includes(t))
        continue
      requireThat(Array.isArray(copy.data[t]), 'format', 'Table absente de la sauvegarde.')
      const compatible = ['local_posts','gn_messages','house_board'].includes(t)&&pending.includes('196-protection-joueurs.sql')
        ? copy.data[t].map(record=>({...(record as object),hidden:false}))
        : t==='people' && pending.includes('186-sans-maison.sql')
        ? copy.data[t].map(record=>({...(record as object),seeking_house:false}))
        : t==='health_cases' && pending.includes('172-college.sql')
        ? copy.data[t].map(record=>({...(record as object),fee:0,treated_at:null,practitioner:null}))
        : t==='eco_freight' && pending.includes('171-rancons.sql')
        ? copy.data[t].map(record=>({...(record as object),premium:0,protection:null,raid_seed:null}))
        : t==='corsair_commissions' && pending.includes('171-rancons.sql')
        ? copy.data[t].map(record=>({...(record as object),scope:'voyageurs',cargo_hits:0}))
        : t==='secrets_arrivals' && pending.includes('161-secrets-recherches.sql')
        ? copy.data[t].map(record=>({...(record as object),scheduled_by:null}))
        : t==='comptoir_loans' && pending.includes('159-comptoirs-arbitrages.sql')
        ? copy.data[t].map(record=>({...(record as object),waived:0}))
        : t==='comptoir_concessions' && pending.includes('157-comptoirs-concessions.sql')
        ? copy.data[t].map(record=>({...(record as object),exclusive:false,harvest_percent:0}))
        : t==='comptoir_v60_terms' && pending.includes('156-comptoirs-creations.sql')
        ? copy.data[t].map(record=>({...(record as object),transmissible:true}))
        : t === 'editions' && pending.includes(wikiMigration)
        ? copy.data[t].map(record => ({ ...(record as object), wiki_revision: 0 }))
        : t === 'war_groups' && pending.includes('034-operations-orbitales.sql')
          ? copy.data[t].map(record => ({ ...(record as object), orbital: false }))
          : t === 'war_caps' && pending.includes('034-operations-orbitales.sql')
            ? copy.data[t].map(record => ({ ...(record as object), squadrons: 0 }))
            : copy.data[t]
      const records = t==='applications' && pending.includes('183-premiers-pas.sql')
        ? compatible.map(record=>({...(record as object),recruiter_offer:false}))
        : t === 'war_groups' && pending.includes('050-commandement-maison.sql')
        ? compatible.map(record => ({...(record as object),description:''}))
        : t==='frontier_colonies_v51' && pending.includes('091-chantier-embarque-v51.sql')
          ? compatible.map(record=>({...(record as object),boarded_rations:0,unloaded:false}))
          : t==='oracle_verses' && pending.includes('120-oracle-corpus.sql')
            ? compatible.map(record=>({...(record as object),kind:'simulation'})) : compatible
      await c.query(
        `INSERT INTO "${t}" OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_recordset(NULL::"${t}",$1::jsonb)`,
        [JSON.stringify(records)],
      )
    }
    if(pending.includes('196-protection-joueurs.sql')){
      await c.query(`INSERT INTO account_erasure_cases(account,receipt_digest,requested_at)
        SELECT DISTINCT ON(s.account) s.account,gen_random_uuid()::text,s.created_at
        FROM support s WHERE s.subject='Suppression de mon compte et de mes données'
        ORDER BY s.account,s.created_at ON CONFLICT DO NOTHING`)
      await c.query(`INSERT INTO account_erasure_cases(public_ticket,receipt_digest,requested_at)
        SELECT id,coalesce(tracking,gen_random_uuid()::text),created_at FROM public_support
        WHERE subject='Suppression de mon compte et de mes données' ON CONFLICT DO NOTHING`)
    }
    if (pending.includes(atlasMigration)) {
      await c.query('INSERT INTO welcome_settings DEFAULT VALUES')
      await installReferenceWorlds(c)
      await installWelcome(c)
      await c.query('SELECT import_legacy_reception()')
    }
    if (atlas && !pending.includes(atlasMigration)) await installWelcome(c)
    if (legacy) await c.query(await readFile('migrations/' + fix, 'utf8'))
    if (pending.includes(armorialMigration))
      await c.query(await readFile('migrations/' + armorialMigration, 'utf8'))
    if (pending.includes(ducalMigration)) await c.query(await readFile('migrations/'+ducalMigration,'utf8'))
    if (pending.includes('044-livree-rouge-ordan.sql'))
      await c.query(await readFile('migrations/044-livree-rouge-ordan.sql','utf8'))
    await c.query(
      `SELECT setval(pg_get_serial_sequence('events','seq'),COALESCE(max(seq),1),max(seq) IS NOT NULL) FROM events`,
    )
    if(schema.includes('046-complaintes-et-rumeurs.sql'))
      await c.query("SELECT setval(pg_get_serial_sequence('premium_policies','seq'),coalesce(max(seq),1),max(seq) IS NOT NULL) FROM premium_policies")
    if(schema.includes('129-accueil-feodal-v54.sql')) await c.query("SELECT setval(pg_get_serial_sequence('house_rank_history_v54','id'),coalesce(max(id),1),max(id) IS NOT NULL) FROM house_rank_history_v54")
    await c.query('COMMIT')
  } catch (e) {
    await c.query('ROLLBACK')
    throw e
  } finally {
    c.release()
  }
}
