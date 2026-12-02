-- La Saison mondaine conserve ses identifiants de réception et ses cartons.
ALTER TABLE social_guests DROP CONSTRAINT social_guests_reply_check;
ALTER TABLE social_guests ADD CONSTRAINT social_guests_reply_check CHECK
 (reply IN ('invité','accepté','décliné','en attente','place proposée','à confirmer','demande','désisté'));
CREATE TABLE gn_events (
 event uuid PRIMARY KEY REFERENCES social_receptions, state text NOT NULL CHECK(state IN ('brouillon','publié','clos','annulé')),
 audience text NOT NULL CHECK(audience IN ('cartons','maison','ouverte')), capacity int CHECK(capacity BETWEEN 1 AND 999),
 admission text NOT NULL CHECK(admission IN ('directe','sur demande')), ends_at timestamptz NOT NULL,
 public_place text NOT NULL DEFAULT '', contact text NOT NULL DEFAULT '', access_notes text NOT NULL DEFAULT '',
 fees text NOT NULL DEFAULT '', signature text NOT NULL DEFAULT 'personnelle', signer_house text REFERENCES houses, house_scope text NOT NULL REFERENCES houses,
 revision int NOT NULL DEFAULT 1, report text NOT NULL DEFAULT '', paused boolean NOT NULL DEFAULT false
);
CREATE TABLE gn_delegations (event uuid REFERENCES gn_events, account uuid REFERENCES accounts,
 scope text CHECK(scope IN ('accueil','programme','atelier')), until_at timestamptz NOT NULL, active boolean NOT NULL DEFAULT true, PRIMARY KEY(event,account,scope));
CREATE TABLE gn_guest_options (event uuid, account uuid, in_directory boolean NOT NULL DEFAULT false,
 queued_at timestamptz NOT NULL DEFAULT statement_timestamp(), checked_in boolean NOT NULL DEFAULT false,
 PRIMARY KEY(event,account), FOREIGN KEY(event,account) REFERENCES social_guests(reception,guest));
CREATE TABLE gn_programme (id uuid PRIMARY KEY, event uuid NOT NULL REFERENCES gn_events,
 label text NOT NULL, starts int NOT NULL CHECK(starts>=0), duration int NOT NULL CHECK(duration>0), room text NOT NULL DEFAULT '', meetings boolean NOT NULL DEFAULT false, withdrawn boolean NOT NULL DEFAULT false);
CREATE TABLE gn_appointments (id uuid PRIMARY KEY, slot uuid NOT NULL REFERENCES gn_programme, proposer uuid NOT NULL REFERENCES accounts, subject text NOT NULL,
 state text NOT NULL DEFAULT 'proposé' CHECK(state IN ('proposé','confirmé','retiré')));
CREATE TABLE gn_partners (appointment uuid REFERENCES gn_appointments, account uuid REFERENCES accounts, consent boolean NOT NULL DEFAULT false, PRIMARY KEY(appointment,account));
CREATE TABLE gn_seats (event uuid, account uuid, table_name text NOT NULL, position int NOT NULL CHECK(position>0),
 public boolean NOT NULL DEFAULT false, PRIMARY KEY(event,account), UNIQUE(event,table_name,position),
 FOREIGN KEY(event,account) REFERENCES social_guests(reception,guest));
CREATE TABLE gn_scenarios (event uuid PRIMARY KEY REFERENCES gn_events, intro text NOT NULL, question text NOT NULL,
 alternative text NOT NULL, ending text NOT NULL, revealed boolean NOT NULL DEFAULT false, revision int NOT NULL DEFAULT 1);
CREATE TABLE gn_props (id uuid PRIMARY KEY, event uuid NOT NULL REFERENCES gn_events, code text NOT NULL UNIQUE,
 level text NOT NULL CHECK(level IN ('A','B','C')), version int NOT NULL DEFAULT 1, shareable boolean NOT NULL DEFAULT false, early boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT true, object_id uuid REFERENCES pro_relics,
 CHECK((level='C')=(object_id IS NOT NULL)));
CREATE TABLE gn_editions (prop uuid REFERENCES gn_props, version int CHECK(version>0), card uuid NOT NULL UNIQUE REFERENCES pro_cards,
 reason text NOT NULL DEFAULT '', issued_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(prop,version));
CREATE TABLE gn_shares (card uuid REFERENCES gn_editions(card), person uuid REFERENCES people,skill text NOT NULL, sender uuid NOT NULL REFERENCES people,
 PRIMARY KEY(card,person,skill));
CREATE TABLE gn_messages (id uuid PRIMARY KEY, event uuid NOT NULL REFERENCES gn_events, author uuid NOT NULL REFERENCES accounts,
 kind text NOT NULL CHECK(kind IN ('programme','pratique','interruption')), body text NOT NULL, posted_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE gn_incidents (id uuid PRIMARY KEY, event uuid NOT NULL REFERENCES gn_events, reporter uuid NOT NULL REFERENCES accounts,
 note text NOT NULL, filed_at timestamptz NOT NULL DEFAULT now(), closed_by uuid REFERENCES accounts, handling text NOT NULL DEFAULT '');
CREATE TABLE gn_templates (id uuid PRIMARY KEY, title text NOT NULL, brief text NOT NULL, proof text NOT NULL, source text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('constat','indice')), lead uuid REFERENCES pro_leads, registrar uuid NOT NULL REFERENCES accounts,
 autonomous boolean NOT NULL DEFAULT false, CHECK((kind='indice')=(lead IS NOT NULL)));
CREATE TABLE gn_effect_plans (model uuid PRIMARY KEY REFERENCES gn_templates, cycle int NOT NULL REFERENCES eco_cycles, site text NOT NULL REFERENCES war_sites,
 kind text NOT NULL CHECK(kind IN ('avantage','neutralisation')), army text REFERENCES war_groups, CHECK((kind='avantage')=(army IS NOT NULL)));
CREATE TABLE gn_template_events (model uuid REFERENCES gn_templates, event uuid REFERENCES gn_events, PRIMARY KEY(model,event));
CREATE TABLE gn_missions (id uuid PRIMARY KEY, event uuid NOT NULL REFERENCES gn_events, model uuid NOT NULL REFERENCES gn_templates,
 applicant uuid NOT NULL REFERENCES accounts, proposal text NOT NULL, guest uuid NOT NULL REFERENCES accounts, referee uuid REFERENCES accounts,
 consent boolean NOT NULL DEFAULT false, state text NOT NULL DEFAULT 'soumise' CHECK(state IN ('soumise','prévalidée','ouverte','soumise au greffe','reconnue','retirée','refusée')),
 revision int NOT NULL DEFAULT 1, checked_version int, official uuid REFERENCES accounts, until_at timestamptz, cycle int REFERENCES eco_cycles,
 report text NOT NULL DEFAULT '', report_until timestamptz, occurred_at timestamptz, reported_paper boolean NOT NULL DEFAULT false, verification text NOT NULL DEFAULT '', applied_at timestamptz);
CREATE TABLE gn_scene_cards (id uuid PRIMARY KEY,mission uuid NOT NULL REFERENCES gn_missions,referee uuid NOT NULL REFERENCES accounts,kind text NOT NULL CHECK(kind IN ('retenue narrative','hors d’action')),
 brief text NOT NULL, alternative text NOT NULL,until_at timestamptz NOT NULL,consented_at timestamptz,state text NOT NULL DEFAULT 'proposée' CHECK(state IN ('proposée','active','stabilisée','traitée','retirée','terminée')),outcome text NOT NULL DEFAULT '');
CREATE TABLE gn_treatments (card uuid PRIMARY KEY REFERENCES gn_scene_cards, helper uuid NOT NULL REFERENCES accounts, skill text NOT NULL CHECK(skill IN ('PREMIERS_SOINS','MEDECINE')),begun timestamptz,done boolean NOT NULL DEFAULT false);
CREATE TABLE gn_facts (mission uuid PRIMARY KEY REFERENCES gn_missions, model uuid NOT NULL REFERENCES gn_templates,
 beneficiary uuid NOT NULL REFERENCES people, evidence text NOT NULL, registrar uuid NOT NULL REFERENCES accounts,
 written_at timestamptz NOT NULL DEFAULT now(), UNIQUE(model,beneficiary));
CREATE TABLE gn_effects (mission uuid PRIMARY KEY REFERENCES gn_facts, cycle int NOT NULL REFERENCES eco_cycles, site text NOT NULL REFERENCES war_sites,
 kind text NOT NULL CHECK(kind IN ('avantage','neutralisation')), army text REFERENCES war_groups, UNIQUE(cycle,site), CHECK((kind='avantage')=(army IS NOT NULL)));
CREATE TABLE gn_windows (id uuid PRIMARY KEY, mission uuid NOT NULL REFERENCES gn_missions, label text NOT NULL, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 state text NOT NULL DEFAULT 'prévue' CHECK(state IN ('prévue','ouverte','suspendue','close')),paused_at timestamptz, CHECK(ends_at>starts_at));
CREATE TABLE gn_goals (id uuid PRIMARY KEY, mission uuid NOT NULL REFERENCES gn_missions, name text NOT NULL, criterion text NOT NULL);
CREATE TABLE gn_referees (mission uuid REFERENCES gn_missions, account uuid REFERENCES accounts, active boolean NOT NULL DEFAULT true, PRIMARY KEY(mission,account));
CREATE TABLE gn_findings (period uuid REFERENCES gn_windows, goal uuid REFERENCES gn_goals, referee uuid REFERENCES accounts,
 side text NOT NULL CHECK(side IN ('Azur','Or','aucune')), proof text NOT NULL, PRIMARY KEY(period,goal,referee));
CREATE TABLE gn_scores (period uuid REFERENCES gn_windows, goal uuid REFERENCES gn_goals, side text NOT NULL CHECK(side IN ('Azur','Or','aucune')),
 registrar uuid NOT NULL REFERENCES accounts, reason text NOT NULL, revision int NOT NULL DEFAULT 1, PRIMARY KEY(period,goal));
CREATE TABLE gn_receipts (actor uuid REFERENCES accounts, request uuid, fingerprint text NOT NULL, destination text NOT NULL,
 PRIMARY KEY(actor,request));
CREATE INDEX gn_props_event ON gn_props(event);
CREATE INDEX gn_mission_event ON gn_missions(event);
