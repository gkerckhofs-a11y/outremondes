-- A ceremony sheet is a proposal attached to an existing programme slot.
-- It is neither a mandate, a modification of the slot, nor a legal/ritual act.
CREATE TABLE ceremony_plans_v64 (
 id uuid PRIMARY KEY,
 event uuid NOT NULL REFERENCES gn_events,
 slot uuid NOT NULL REFERENCES gn_programme,
 host_person uuid NOT NULL REFERENCES people,
 host_account uuid NOT NULL REFERENCES accounts,
 host_house text NOT NULL REFERENCES houses,
 preparer_person uuid NOT NULL REFERENCES people,
 preparer_account uuid NOT NULL REFERENCES accounts,
 preparer_house text NOT NULL REFERENCES houses,
 preparer_name text NOT NULL,
 request text NOT NULL CHECK(char_length(btrim(request)) BETWEEN 1 AND 1600),
 state text NOT NULL DEFAULT 'demandé' CHECK(state IN ('demandé','brouillon','transmis','à corriger','validé','retiré')),
 revision int NOT NULL DEFAULT 1 CHECK(revision>0),
 event_revision int NOT NULL CHECK(event_revision>0),
 context_hash text NOT NULL CHECK(context_hash ~ '^[0-9a-f]{64}
 payload jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(payload)='object'),
 decision_note text NOT NULL DEFAULT '',
 chosen text CHECK(chosen IN ('A','B')),
 shared boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK((state='validé')=(chosen IS NOT NULL)),
 CHECK(NOT shared OR state='validé')
);
CREATE INDEX ceremony_plans_event_v64 ON ceremony_plans_v64(event,slot);
CREATE INDEX ceremony_plans_preparer_v64 ON ceremony_plans_v64(preparer_person,preparer_account);
CREATE UNIQUE INDEX ceremony_plans_one_open_v64 ON ceremony_plans_v64(event,slot) WHERE state<>'retiré';
CREATE TABLE ceremony_plan_history_v64 (
 plan uuid REFERENCES ceremony_plans_v64,
 revision int,
 actor uuid NOT NULL REFERENCES accounts,
 action text NOT NULL,
 record jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(plan,revision)
);
-- Official rules of etiquette remain separate from competency Wiki notices.
CREATE TABLE court_customs_v64 (
 id uuid PRIMARY KEY,
 previous uuid REFERENCES court_customs_v64,
 proposer_person uuid NOT NULL REFERENCES people,
 proposer_account uuid NOT NULL REFERENCES accounts,
 proposer_house text NOT NULL REFERENCES houses,
 proposer_name text NOT NULL,
 topic text NOT NULL CHECK(char_length(btrim(topic)) BETWEEN 1 AND 140),
 suggestion text NOT NULL CHECK(char_length(btrim(suggestion)) BETWEEN 1 AND 2500),
 basis text NOT NULL DEFAULT '' CHECK(char_length(basis)<=1200),
 state text NOT NULL DEFAULT 'proposée' CHECK(state IN ('proposée','brouillon','soumise','à corriger','publiée','refusée','retirée','remplacée')),
 revision int NOT NULL DEFAULT 1 CHECK(revision>0),
 writer_person uuid REFERENCES people,
 writer_account uuid REFERENCES accounts,
 writer_house text REFERENCES houses,
 writer_name text,
 title text NOT NULL DEFAULT '' CHECK(char_length(title)<=140),
 body text NOT NULL DEFAULT '' CHECK(char_length(body)<=5000),
 source text NOT NULL DEFAULT '' CHECK(char_length(source)<=1200),
 reviewer_account uuid REFERENCES accounts,
 reviewer_name text,
 decision_note text NOT NULL DEFAULT '',
 published_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK(previous IS NULL OR previous<>id),
 CHECK(num_nonnulls(writer_person,writer_account,writer_house,writer_name) IN (0,4)),
 CHECK((state IN ('publiée','remplacée'))=(published_at IS NOT NULL)),
 CHECK(published_at IS NULL OR (writer_account IS NOT NULL AND reviewer_account IS NOT NULL AND reviewer_account<>writer_account AND reviewer_account<>proposer_account))
);
CREATE INDEX court_customs_state_v64 ON court_customs_v64(state,updated_at DESC);
CREATE TABLE court_custom_history_v64 (
 custom uuid REFERENCES court_customs_v64,
 revision int,
 actor uuid NOT NULL REFERENCES accounts,
 action text NOT NULL,
 record jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(custom,revision)
);
),
 payload jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(payload)='object'),
 decision_note text NOT NULL DEFAULT '',
 chosen text CHECK(chosen IN ('A','B')),
 shared boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK((state='validé')=(chosen IS NOT NULL)),
 CHECK(NOT shared OR state='validé')
);
CREATE INDEX ceremony_plans_event_v64 ON ceremony_plans_v64(event,slot);
CREATE INDEX ceremony_plans_preparer_v64 ON ceremony_plans_v64(preparer_person,preparer_account);
CREATE UNIQUE INDEX ceremony_plans_one_open_v64 ON ceremony_plans_v64(event,slot) WHERE state<>'retiré';
CREATE TABLE ceremony_plan_history_v64 (
 plan uuid REFERENCES ceremony_plans_v64,
 revision int,
 actor uuid NOT NULL REFERENCES accounts,
 action text NOT NULL,
 record jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(plan,revision)
);
-- Official rules of etiquette remain separate from competency Wiki notices.
CREATE TABLE court_customs_v64 (
 id uuid PRIMARY KEY,
 previous uuid REFERENCES court_customs_v64,
 proposer_person uuid NOT NULL REFERENCES people,
 proposer_account uuid NOT NULL REFERENCES accounts,
 proposer_house text NOT NULL REFERENCES houses,
 proposer_name text NOT NULL,
 topic text NOT NULL CHECK(char_length(btrim(topic)) BETWEEN 1 AND 140),
 suggestion text NOT NULL CHECK(char_length(btrim(suggestion)) BETWEEN 1 AND 2500),
 basis text NOT NULL DEFAULT '' CHECK(char_length(basis)<=1200),
 state text NOT NULL DEFAULT 'proposée' CHECK(state IN ('proposée','brouillon','soumise','à corriger','publiée','refusée','retirée','remplacée')),
 revision int NOT NULL DEFAULT 1 CHECK(revision>0),
 writer_person uuid REFERENCES people,
 writer_account uuid REFERENCES accounts,
 writer_house text REFERENCES houses,
 writer_name text,
 title text NOT NULL DEFAULT '' CHECK(char_length(title)<=140),
 body text NOT NULL DEFAULT '' CHECK(char_length(body)<=5000),
 source text NOT NULL DEFAULT '' CHECK(char_length(source)<=1200),
 reviewer_account uuid REFERENCES accounts,
 reviewer_name text,
 decision_note text NOT NULL DEFAULT '',
 published_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK(previous IS NULL OR previous<>id),
 CHECK(num_nonnulls(writer_person,writer_account,writer_house,writer_name) IN (0,4)),
 CHECK((state IN ('publiée','remplacée'))=(published_at IS NOT NULL)),
 CHECK(published_at IS NULL OR (writer_account IS NOT NULL AND reviewer_account IS NOT NULL AND reviewer_account<>writer_account AND reviewer_account<>proposer_account))
);
CREATE INDEX court_customs_state_v64 ON court_customs_v64(state,updated_at DESC);
CREATE TABLE court_custom_history_v64 (
 custom uuid REFERENCES court_customs_v64,
 revision int,
 actor uuid NOT NULL REFERENCES accounts,
 action text NOT NULL,
 record jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(custom,revision)
);
