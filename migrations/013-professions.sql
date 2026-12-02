-- No membership, grade or mandate follows from a profession or a House title.
CREATE VIEW pro_players AS
  SELECT p.id,p.account,p.house,p.profession,p.skills,p.sheet,p.published,
    coalesce(nullif(p.sheet->>'nom',''),'Personnage') AS name
  FROM people p JOIN accounts a ON a.id=p.account JOIN seats s ON s.account=a.id AND s.house=p.house
    JOIN houses h ON h.id=p.house WHERE p.state='actif' AND s.state='actif' AND a.verified AND NOT a.suspended
    AND a.kind IN ('player','test','npc') AND h.state IN ('historique','reconnu');
CREATE TABLE pro_mandates (
  person uuid REFERENCES people, role text CHECK(role IN ('enseigner','attester','examiner','admettre','trésor-guilde','maître-chevalier','garde-chapitre')), scope text,
  source text NOT NULL CHECK(btrim(source)<>''), registrar uuid REFERENCES accounts NOT NULL,
  until_at timestamptz NOT NULL, active boolean NOT NULL DEFAULT true, PRIMARY KEY(person,role,scope)
);
CREATE TABLE pro_affiliations (
  person uuid REFERENCES people, guild text CHECK(guild IN ('commerce','sciences','arts','passeurs','explorateurs')),
  state text NOT NULL CHECK(state IN ('demandée','admise','active','retirée','refusée')),
  reviewer uuid REFERENCES people, principal boolean NOT NULL DEFAULT false, revision int NOT NULL DEFAULT 1,
  PRIMARY KEY(person,guild), CHECK(NOT principal OR state='active'), CHECK(person<>reviewer)
);
CREATE UNIQUE INDEX pro_one_guild ON pro_affiliations(person) WHERE principal;
CREATE TABLE pro_listings (
  id uuid PRIMARY KEY, person uuid NOT NULL REFERENCES people, skill text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('service','formation')), description text NOT NULL, availability text NOT NULL,
  active boolean NOT NULL DEFAULT true, revision int NOT NULL DEFAULT 1, UNIQUE(person,skill,kind)
);
CREATE TABLE pro_contracts (
  id uuid PRIMARY KEY, cycle integer NOT NULL REFERENCES eco_cycles, listing uuid NOT NULL REFERENCES pro_listings,
  client uuid NOT NULL REFERENCES people, provider uuid NOT NULL REFERENCES people, skill text NOT NULL,
  payer text NOT NULL, price int NOT NULL CHECK(price>=0), significant boolean NOT NULL, terms text NOT NULL, rights text NOT NULL,
  delivery text NOT NULL DEFAULT '', state text NOT NULL DEFAULT 'proposée'
    CHECK(state IN ('proposée','signée','livrée','confirmée','réglée','annulée','expirée')),
  revision int NOT NULL DEFAULT 1, reason text NOT NULL DEFAULT '', CHECK(client<>provider)
);
CREATE INDEX pro_contract_parties ON pro_contracts(cycle,provider,client);
CREATE TABLE pro_lessons (
  id uuid PRIMARY KEY, listing uuid NOT NULL REFERENCES pro_listings, student uuid NOT NULL REFERENCES people,
  teacher uuid NOT NULL REFERENCES people, skill text NOT NULL, subject text NOT NULL, format text NOT NULL CHECK(format IN ('à distance','en présence','travail accompagné')),
  state text NOT NULL DEFAULT 'demandée' CHECK(state IN ('demandée','acceptée','attestée','confirmée','acquise','annulée')),
  proof text NOT NULL DEFAULT '', revision int NOT NULL DEFAULT 1, CHECK(student<>teacher)
);
CREATE UNIQUE INDEX pro_one_lesson ON pro_lessons(student,skill) WHERE state<>'annulée';
CREATE TABLE pro_evidence (
  id text PRIMARY KEY, person uuid NOT NULL REFERENCES people, cycle int NOT NULL REFERENCES eco_cycles, skill text NOT NULL,
  title text NOT NULL, proof text NOT NULL, party uuid REFERENCES people, reference text NOT NULL,
  state text NOT NULL DEFAULT 'à examiner' CHECK(state IN ('à examiner','reconnue','refusée','en recours')),
  witness uuid REFERENCES accounts, reason text NOT NULL DEFAULT '', appeal text NOT NULL DEFAULT '', revision int NOT NULL DEFAULT 1,
  UNIQUE(person,reference)
);
CREATE TABLE pro_marks (
  person uuid REFERENCES people, cycle int REFERENCES eco_cycles, evidence text NOT NULL UNIQUE REFERENCES pro_evidence,
  spent uuid REFERENCES pro_lessons, PRIMARY KEY(person,cycle)
);
CREATE TABLE pro_grades (
  id uuid PRIMARY KEY, person uuid NOT NULL REFERENCES people, guild text NOT NULL, skill text NOT NULL,
  rank text NOT NULL CHECK(rank IN ('apprenti','compagnon','maître')), evidence text[] NOT NULL,
  work text NOT NULL DEFAULT '', beneficiary uuid REFERENCES people,
  state text NOT NULL DEFAULT 'proposé' CHECK(state IN ('proposé','reconnu','retiré')),
  FOREIGN KEY(person,guild) REFERENCES pro_affiliations(person,guild)
);
CREATE UNIQUE INDEX pro_one_grade ON pro_grades(person,guild,skill,rank) WHERE state<>'retiré';
CREATE TABLE pro_reviews (
  dossier uuid REFERENCES pro_grades, peer uuid REFERENCES people, source text NOT NULL,
  PRIMARY KEY(dossier,peer)
);
CREATE TABLE pro_leads (
  id uuid PRIMARY KEY, title text NOT NULL, brief text NOT NULL, stages text[] NOT NULL CHECK(cardinality(stages)=3),
  degree int NOT NULL DEFAULT 0 CHECK(degree BETWEEN 0 AND 3), creator uuid NOT NULL REFERENCES accounts, origin text NOT NULL,
  recognition text, registered_by uuid REFERENCES accounts
);
CREATE TABLE pro_lead_readers (
  lead uuid REFERENCES pro_leads, person uuid REFERENCES people, PRIMARY KEY(lead,person)
);
CREATE TABLE pro_studies (
  id uuid PRIMARY KEY, lead uuid NOT NULL REFERENCES pro_leads, step int NOT NULL CHECK(step BETWEEN 1 AND 3),
  cycle int NOT NULL REFERENCES eco_cycles, cartographer uuid NOT NULL REFERENCES people, partner uuid NOT NULL REFERENCES people,
  payer text NOT NULL, depot text NOT NULL REFERENCES fiefs, partner_skill text CHECK(partner_skill IN ('RECHERCHE','NAVIGATION')), state text NOT NULL DEFAULT 'proposée'
    CHECK(state IN ('proposée','réservée','achevée','annulée','expirée')), revision int NOT NULL DEFAULT 1,
  result text NOT NULL DEFAULT '', CHECK(cartographer<>partner)
);
CREATE UNIQUE INDEX pro_single_stage ON pro_studies(lead,step) WHERE state IN ('réservée','achevée');
CREATE TABLE pro_slots (
  cycle int REFERENCES eco_cycles, person uuid REFERENCES people, kind text NOT NULL CHECK(kind IN ('commande','étude','œuvre','recherche','analyse')),
  ref uuid NOT NULL, state text NOT NULL CHECK(state IN ('réservée','effectuée','libérée')),
  PRIMARY KEY(cycle,person,kind,ref)
);
CREATE UNIQUE INDEX pro_one_action ON pro_slots(cycle,person) WHERE state IN ('réservée','effectuée');
CREATE TABLE pro_seals (
  cycle int REFERENCES eco_cycles, kind text CHECK(kind IN ('commande','étude','œuvre','recherche','analyse')), ref uuid,
  accepted boolean NOT NULL, reason text NOT NULL, PRIMARY KEY(cycle,kind,ref)
);
CREATE TABLE pro_dossier_rights (
  lead uuid REFERENCES pro_leads, person uuid REFERENCES people, transferable boolean NOT NULL, PRIMARY KEY(lead,person)
);
CREATE TABLE pro_dossier_sales (
  id uuid PRIMARY KEY, lead uuid NOT NULL REFERENCES pro_leads, seller uuid NOT NULL REFERENCES people,
  buyer uuid NOT NULL REFERENCES people, price int NOT NULL CHECK(price>=0), transferable boolean NOT NULL,
  seller_house text REFERENCES houses,buyer_house text REFERENCES houses,
  exclusive_cycles smallint NOT NULL DEFAULT 0 CHECK(exclusive_cycles BETWEEN 0 AND 2), agreement_cycle int REFERENCES eco_cycles,
  state text NOT NULL DEFAULT 'offerte' CHECK(state IN ('offerte','réglée','retirée')), CHECK(seller<>buyer)
);
CREATE TABLE pro_art (
  id uuid PRIMARY KEY, cycle int NOT NULL REFERENCES eco_cycles, author uuid NOT NULL REFERENCES people,
  work uuid NOT NULL, edition int NOT NULL, target_kind text NOT NULL CHECK(target_kind IN ('personnage','maison')),
  target text NOT NULL, effect int NOT NULL CHECK(effect IN (-1,1)), context text NOT NULL,
  state text NOT NULL DEFAULT 'présentée' CHECK(state IN ('présentée','retirée','retenue','écartée')), reason text NOT NULL DEFAULT '',
  FOREIGN KEY(work,edition) REFERENCES editions(work,version)
);
CREATE UNIQUE INDEX pro_work_cycle ON pro_art(work,cycle) WHERE state<>'retirée';
CREATE TABLE pro_art_votes (
  cycle int REFERENCES eco_cycles, house text REFERENCES houses, piece uuid NOT NULL REFERENCES pro_art, signer uuid NOT NULL REFERENCES people,
  signed_at timestamptz NOT NULL DEFAULT statement_timestamp(), PRIMARY KEY(cycle,house)
);
CREATE TABLE pro_art_counts (piece uuid PRIMARY KEY REFERENCES pro_art, votes int NOT NULL, threshold_at timestamptz);
CREATE TABLE pro_prestige (
  cycle int REFERENCES eco_cycles, target_kind text, target text, initial int NOT NULL CHECK(initial BETWEEN 0 AND 6),
  delta int NOT NULL, final int NOT NULL CHECK(final BETWEEN 0 AND 6), PRIMARY KEY(cycle,target_kind,target)
);
ALTER TABLE eco_projects DROP CONSTRAINT eco_projects_task_check;
ALTER TABLE eco_projects ADD CHECK(task IN ('réparer','entrepôt','légion','fortification','établissement'));
CREATE TABLE pro_facilities (
  id uuid PRIMARY KEY, cycle int NOT NULL REFERENCES eco_cycles, fief text NOT NULL REFERENCES fiefs, house text NOT NULL REFERENCES houses,
  master uuid NOT NULL REFERENCES people, skill text NOT NULL, owner text NOT NULL, name text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('école','atelier','comptoir','salon','laboratoire')),
  financier uuid REFERENCES people, local_signer uuid REFERENCES people, accord text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT 'proposé' CHECK(state IN ('proposé','financé','inscrit','construit','actif','écarté')),
  active_from int, revision int NOT NULL DEFAULT 1
);
CREATE TABLE pro_lab_users (facility uuid REFERENCES pro_facilities, person uuid REFERENCES people, PRIMARY KEY(facility,person));
CREATE TABLE pro_science_models (
  id uuid PRIMARY KEY, title text NOT NULL, kind text NOT NULL CHECK(kind IN ('relevé de vestige','étude de liaison')),
  brief text NOT NULL, finding text NOT NULL, source text NOT NULL, registrar uuid NOT NULL REFERENCES accounts
);
CREATE TABLE pro_research (
  id uuid PRIMARY KEY, model uuid NOT NULL REFERENCES pro_science_models, facility uuid NOT NULL REFERENCES pro_facilities,
  researcher uuid NOT NULL REFERENCES people, patron uuid NOT NULL REFERENCES people, payer text,
  cycle int NOT NULL REFERENCES eco_cycles, stage int NOT NULL DEFAULT 0 CHECK(stage BETWEEN 0 AND 2),
  state text NOT NULL DEFAULT 'proposée' CHECK(state IN ('proposée','réservée','en cours','achevée','annulée')),
  result text NOT NULL DEFAULT '', revision int NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX pro_lab_research ON pro_research(facility) WHERE state IN ('réservée','en cours');
CREATE UNIQUE INDEX pro_scientist_research ON pro_research(researcher) WHERE state IN ('réservée','en cours');
CREATE TABLE pro_knights (
 person uuid PRIMARY KEY REFERENCES people, chapter text NOT NULL CHECK(chapter IN ('reliquaire','veilleurs','aube','seuil')),
 act uuid NOT NULL UNIQUE REFERENCES nobility_acts
);
CREATE TABLE pro_honors (
 cycle int REFERENCES eco_cycles, person uuid REFERENCES people, seals integer NOT NULL CHECK(seals>=0),
 source text NOT NULL, registrar uuid NOT NULL REFERENCES accounts, PRIMARY KEY(cycle,person)
);
CREATE TABLE pro_novices (
 id uuid PRIMARY KEY, person uuid NOT NULL REFERENCES people, mentor uuid NOT NULL REFERENCES people, chapter text NOT NULL,
 since int NOT NULL REFERENCES eco_cycles, recorded_seals integer CHECK(recorded_seals>=0), requested int REFERENCES eco_cycles, proofs text[] NOT NULL DEFAULT '{}',
 visibility text NOT NULL DEFAULT 'PRIVATE' CHECK(visibility IN ('PRIVATE','PUBLIC')),
 state text NOT NULL DEFAULT 'demandé' CHECK(state IN ('demandé','noviciat','examen','adoubé','retiré')), revision int NOT NULL DEFAULT 1,
 CHECK(person<>mentor)
);
CREATE UNIQUE INDEX pro_single_novice ON pro_novices(person) WHERE state<>'retiré';
CREATE TABLE pro_knight_reviews (novice uuid REFERENCES pro_novices, knight uuid REFERENCES people, reason text NOT NULL, PRIMARY KEY(novice,knight));
CREATE TABLE pro_relics (
 id uuid PRIMARY KEY, chapter text NOT NULL, kind text NOT NULL CHECK(kind IN ('lame','armure')), name text NOT NULL, origin text NOT NULL
);
CREATE TABLE pro_custody (
 id uuid PRIMARY KEY, item uuid NOT NULL REFERENCES pro_relics, knight uuid NOT NULL REFERENCES people, grantor uuid NOT NULL REFERENCES people,
 source text NOT NULL, state text NOT NULL DEFAULT 'proposée' CHECK(state IN ('proposée','active','restituée','refusée')),
 received_at timestamptz, ended_at timestamptz
);
CREATE UNIQUE INDEX pro_one_custodian ON pro_custody(item) WHERE state IN ('proposée','active');
CREATE TABLE pro_communions (
 id uuid PRIMARY KEY, cycle int NOT NULL REFERENCES eco_cycles, knight uuid NOT NULL REFERENCES people, chapter text NOT NULL,
 blade uuid NOT NULL REFERENCES pro_relics, armor uuid NOT NULL REFERENCES pro_relics, patron uuid NOT NULL REFERENCES people, depot text NOT NULL REFERENCES fiefs,
 guardian uuid REFERENCES people, payer text, state text NOT NULL DEFAULT 'demandée' CHECK(state IN ('demandée','autorisée','financée','active','échue','écartée')), revision int NOT NULL DEFAULT 1,
 UNIQUE(cycle,knight)
);
CREATE TABLE pro_champions (
 cycle int REFERENCES eco_cycles, army text REFERENCES war_groups, knight uuid NOT NULL REFERENCES people, issuer uuid NOT NULL REFERENCES accounts,
 consent boolean NOT NULL DEFAULT false, PRIMARY KEY(cycle,army), UNIQUE(cycle,knight)
);
CREATE TABLE pro_chapter_seals (
 communion uuid PRIMARY KEY REFERENCES pro_communions, accepted boolean NOT NULL, army text REFERENCES war_groups
);
CREATE TABLE pro_cells (id uuid PRIMARY KEY, name text NOT NULL, source text NOT NULL, registrar uuid NOT NULL REFERENCES accounts);
CREATE TABLE pro_confidences (
 id uuid PRIMARY KEY, cell uuid NOT NULL REFERENCES pro_cells, person uuid NOT NULL REFERENCES people, invitation text NOT NULL, history text NOT NULL,
 state text NOT NULL DEFAULT 'proposée' CHECK(state IN ('proposée','acceptée','retirée','refusée')),
 UNIQUE(cell,person)
);
CREATE TABLE pro_private_missions (
 id uuid PRIMARY KEY, membership uuid NOT NULL REFERENCES pro_confidences, title text NOT NULL, brief text NOT NULL, deadline date NOT NULL,
 state text NOT NULL DEFAULT 'proposée' CHECK(state IN ('proposée','acceptée','refusée','remise','close','retirée')), report text NOT NULL DEFAULT '', result text NOT NULL DEFAULT ''
);
CREATE TABLE pro_distinctions (
 id uuid PRIMARY KEY, piece uuid NOT NULL REFERENCES pro_art, emblem text NOT NULL CHECK(emblem IN ('Laurier','Lys','Soleil','Plume','Rose')),
 beneficiary text NOT NULL, kind text NOT NULL CHECK(kind IN ('maison','personnage')), event_ref text NOT NULL, motive text NOT NULL, sources text NOT NULL,
 verification text NOT NULL DEFAULT '', registrar uuid REFERENCES accounts, proclamation text NOT NULL DEFAULT '', public boolean NOT NULL DEFAULT false,
 state text NOT NULL DEFAULT 'proposée' CHECK(state IN ('proposée','vérifiée','refusée','proclamée')), revision integer NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX pro_award_once ON pro_distinctions(kind,beneficiary,event_ref) WHERE state IN ('vérifiée','proclamée');
CREATE TABLE pro_cards (
 id uuid PRIMARY KEY, owner uuid REFERENCES people, registrar uuid REFERENCES accounts, model uuid REFERENCES pro_cards,
 title text NOT NULL, brief text NOT NULL, source text NOT NULL, technique text, question text NOT NULL DEFAULT '', finding text NOT NULL DEFAULT '',
 CHECK((owner IS NULL)=(registrar IS NOT NULL)), CHECK(technique IS NULL OR technique IN ('ANALYSE','RENSEIGNEMENTS'))
);
CREATE TABLE pro_notes (card uuid REFERENCES pro_cards, skill text, note text NOT NULL, PRIMARY KEY(card,skill));
CREATE TABLE pro_card_hosts (card uuid REFERENCES pro_cards, person uuid REFERENCES people, PRIMARY KEY(card,person));
CREATE TABLE pro_guests (card uuid REFERENCES pro_cards, person uuid REFERENCES people, active boolean NOT NULL DEFAULT true, PRIMARY KEY(card,person));
CREATE TABLE pro_analyses (
 id uuid PRIMARY KEY, card uuid NOT NULL REFERENCES pro_cards, person uuid NOT NULL REFERENCES people, cycle int NOT NULL REFERENCES eco_cycles,
 state text NOT NULL DEFAULT 'engagée' CHECK(state IN ('engagée','retirée','résolue','écartée')), result text NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX pro_analysis_once ON pro_analyses(card,person) WHERE state IN ('engagée','résolue');
CREATE TABLE pro_art_guild_votes (
 cycle int REFERENCES eco_cycles, guild text REFERENCES political_seats(seat), piece uuid NOT NULL REFERENCES pro_art, signer uuid NOT NULL REFERENCES people,
 signed_at timestamptz NOT NULL DEFAULT statement_timestamp(), PRIMARY KEY(cycle,guild)
);
CREATE TABLE pro_house_dossiers (lead uuid REFERENCES pro_leads, house text REFERENCES houses, transferable boolean NOT NULL, PRIMARY KEY(lead,house));
CREATE TABLE pro_agenda (cycle int REFERENCES eco_cycles, kind text CHECK(kind IN ('personnage','maison')), subject text, chamber text CHECK(chamber IN ('lords','guildes')), petition uuid NOT NULL UNIQUE REFERENCES political_petitions, PRIMARY KEY(cycle,kind,subject));
