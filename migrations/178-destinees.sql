CREATE TABLE story_domains (
 account uuid REFERENCES accounts, domain text NOT NULL,
 access text NOT NULL CHECK(access IN ('lecture','animation')), PRIMARY KEY(account,domain)
);
CREATE TABLE story_cases (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL, synopsis text NOT NULL,
 domain text NOT NULL, owner uuid NOT NULL REFERENCES accounts, revision int NOT NULL DEFAULT 1,
 stage text NOT NULL DEFAULT 'draft' CHECK(stage IN ('draft','review','live','paused','closed')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE story_team (
 dossier uuid REFERENCES story_cases, account uuid REFERENCES accounts, PRIMARY KEY(dossier,account)
);
CREATE INDEX story_invited ON story_team(account);
CREATE TABLE story_events (
 dossier uuid REFERENCES story_cases, event uuid REFERENCES gn_events, PRIMARY KEY(dossier,event)
);
CREATE TABLE story_clues (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), dossier uuid NOT NULL, event uuid NOT NULL,
 position integer NOT NULL CHECK(position>0), scene text NOT NULL, previous_required boolean NOT NULL,
 title text NOT NULL, body text NOT NULL, art text NOT NULL, image text, instruction text NOT NULL,
 next_step text NOT NULL, module text NOT NULL, single_use boolean NOT NULL, requirement text NOT NULL,
 author uuid NOT NULL REFERENCES accounts, ticket uuid UNIQUE, created_at timestamptz NOT NULL DEFAULT now(),
 handled_by uuid REFERENCES accounts, handled_at timestamptz,
 FOREIGN KEY(dossier,event) REFERENCES story_events, UNIQUE(id,single_use), UNIQUE(dossier,position),
 CHECK(position>1 OR NOT previous_required)
);
CREATE INDEX story_meeting ON story_clues(event) WHERE ticket IS NOT NULL;
CREATE TABLE story_finds (
 clue uuid NOT NULL, single_use boolean NOT NULL, person uuid REFERENCES people,
 note uuid UNIQUE NOT NULL REFERENCES secrets_notes, found_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(clue,single_use) REFERENCES story_clues(id,single_use), PRIMARY KEY(clue,person)
);
CREATE UNIQUE INDEX story_first ON story_finds(clue) WHERE single_use;
