CREATE TABLE fencing_grades_v55 (
 id uuid PRIMARY KEY,
 person uuid NOT NULL REFERENCES people(id),
 school text NOT NULL,
 grade smallint NOT NULL CHECK(grade BETWEEN 0 AND 3),
 source_school text, new_name text, credo text,
 proof text NOT NULL CHECK(btrim(proof)<>''),
 state text NOT NULL DEFAULT 'demandé' CHECK(state IN ('demandé','reconnu','refusé','retiré')),
 reviewer uuid REFERENCES accounts(id), reason text,
 created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz,
 CHECK((grade<3 AND source_school IS NULL AND new_name IS NULL AND credo IS NULL) OR
 (grade=3 AND source_school IS NOT NULL AND new_name IS NOT NULL AND credo IS NOT NULL AND btrim(new_name)<>'' AND btrim(credo)<>'' AND school='fondation-'||id::text)),
 CHECK((state IN ('demandé','retiré') AND reviewer IS NULL AND reason IS NULL) OR
 (state IN ('reconnu','refusé') AND reviewer IS NOT NULL AND reason IS NOT NULL AND btrim(reason)<>'' AND decided_at IS NOT NULL))
);
CREATE UNIQUE INDEX fencing_one_pending_v55 ON fencing_grades_v55(person) WHERE state='demandé';
CREATE UNIQUE INDEX fencing_one_rank_v55 ON fencing_grades_v55(person,school,grade) WHERE state='reconnu';
CREATE UNIQUE INDEX fencing_unique_new_name_v55 ON fencing_grades_v55(lower(new_name)) WHERE grade=3 AND state IN ('demandé','reconnu');
CREATE TABLE fencing_duels_v55 (
 id uuid PRIMARY KEY, proposer uuid NOT NULL REFERENCES people(id), invited uuid NOT NULL REFERENCES people(id),
 title text NOT NULL CHECK(btrim(title)<>''), terms text NOT NULL CHECK(btrim(terms)<>''),
 format text NOT NULL CHECK(format IN ('symbolique','physique')),
 state text NOT NULL DEFAULT 'proposé' CHECK(state IN ('proposé','accepté','autorisé','refusé','retiré','constaté')),
 accepted_at timestamptz, authorized_by uuid REFERENCES accounts(id), authorization text,
 resolved_by uuid REFERENCES accounts(id), resolution text, winner uuid REFERENCES people(id),
 created_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz,
 CHECK(proposer<>invited), CHECK(winner IS NULL OR winner IN (proposer,invited)),
 CHECK(state NOT IN ('accepté','autorisé','constaté') OR accepted_at IS NOT NULL),
 CHECK(state NOT IN ('autorisé','constaté') OR (authorized_by IS NOT NULL AND authorization IS NOT NULL AND btrim(authorization)<>'')),
 CHECK(state<>'constaté' OR (resolved_by IS NOT NULL AND resolution IS NOT NULL AND btrim(resolution)<>'' AND ended_at IS NOT NULL)),
 CHECK(state='constaté' OR (resolved_by IS NULL AND resolution IS NULL AND winner IS NULL))
);
CREATE INDEX fencing_duel_proposer_v55 ON fencing_duels_v55(proposer,created_at);
CREATE INDEX fencing_duel_invited_v55 ON fencing_duels_v55(invited,created_at);
