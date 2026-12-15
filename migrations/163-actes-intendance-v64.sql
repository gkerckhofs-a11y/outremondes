-- Propositions professionnelles sans réservation ni ordre de cycle implicite.
CREATE TABLE house_act_drafts_v64 (
 id uuid PRIMARY KEY,
 house text NOT NULL REFERENCES houses(id),
 cycle integer NOT NULL REFERENCES eco_cycles(number),
 author_person uuid NOT NULL REFERENCES people(id),
 author_account uuid NOT NULL REFERENCES accounts(id),
 author_name text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('construction','convoi')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 label text NOT NULL CHECK(btrim(label)<>''),
 rationale text NOT NULL CHECK(char_length(rationale) BETWEEN 1 AND 1600),
 state text NOT NULL DEFAULT 'brouillon' CHECK(state IN ('brouillon','transmis','à corriger','refusé','signé','retiré')),
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 submitted_at timestamptz,
 decision_note text NOT NULL DEFAULT '',
 signer_account uuid REFERENCES accounts(id),
 signer_person uuid REFERENCES people(id),
 signer_name text,
 execution_id uuid UNIQUE,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK(state<>'brouillon' OR submitted_at IS NULL),
 CHECK(state NOT IN ('transmis','à corriger','refusé','signé') OR submitted_at IS NOT NULL),
 CHECK((state='signé')=(execution_id IS NOT NULL)),
 CHECK((state='signé')=(signer_account IS NOT NULL)),
 CHECK((state='signé')=(signer_person IS NOT NULL)),
 CHECK((state='signé')=(signer_name IS NOT NULL))
);
CREATE INDEX house_act_drafts_v64_scope ON house_act_drafts_v64(house,cycle,state,updated_at DESC);
CREATE INDEX house_act_drafts_v64_author ON house_act_drafts_v64(author_person,author_account);
CREATE TABLE house_act_history_v64 (
 draft uuid NOT NULL REFERENCES house_act_drafts_v64(id),
 revision integer NOT NULL CHECK(revision>0),
 actor uuid NOT NULL REFERENCES accounts(id),
 action text NOT NULL CHECK(action IN ('créer','modifier','transmettre','corriger','refuser','signer','retirer')),
 record jsonb NOT NULL CHECK(jsonb_typeof(record)='object'),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 PRIMARY KEY(draft,revision)
);
