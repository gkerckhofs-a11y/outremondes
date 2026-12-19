CREATE TABLE destiny_team (
 account uuid REFERENCES accounts ON DELETE CASCADE,
 domain text NOT NULL,
 access text NOT NULL CHECK(access IN ('lecture','animation')),
 PRIMARY KEY(account,domain)
);
CREATE TABLE destiny_cases (
 id uuid PRIMARY KEY,
 domain text NOT NULL,
 owner uuid REFERENCES accounts ON DELETE SET NULL,
 title text NOT NULL,
 note text NOT NULL,
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','review','live','closed')),
 revision integer NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE destiny_steps (
 dossier uuid REFERENCES destiny_cases,
 ordinal integer CHECK(ordinal>0),
 token text UNIQUE NOT NULL,
 scene text NOT NULL,
 location text NOT NULL,
 title text NOT NULL,
 story text NOT NULL,
 image bytea,
 mode text NOT NULL CHECK(mode IN ('collectif','unique','suite')),
 followup text NOT NULL,
 handled_by uuid REFERENCES accounts,
 PRIMARY KEY(dossier,ordinal),
 CHECK(mode<>'suite' OR ordinal>1)
);
CREATE TABLE destiny_finds (
 dossier uuid, ordinal integer, person uuid REFERENCES people,
 found_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(dossier,ordinal,person),
 FOREIGN KEY(dossier,ordinal) REFERENCES destiny_steps
);
CREATE INDEX destiny_person ON destiny_finds(person,found_at DESC);
CREATE TABLE destiny_log (
 dossier uuid REFERENCES destiny_cases,
 actor uuid REFERENCES accounts,
 action text NOT NULL,
 seq bigserial PRIMARY KEY,
 created_at timestamptz DEFAULT now()
);
