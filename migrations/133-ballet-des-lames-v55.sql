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
 accepted_at timestamptz, authorized_by uuid REFERENCES accounts(id), authorization_note text,
 resolved_by uuid REFERENCES accounts(id), resolution text, winner uuid REFERENCES people(id),
 proposer_botte text, invited_botte text,
 stake integer NOT NULL DEFAULT 0 CHECK(stake BETWEEN 0 AND 3),
 patron uuid REFERENCES people(id),
 prize integer NOT NULL DEFAULT 0 CHECK(prize BETWEEN 0 AND 3),
 patron_accepted_at timestamptz, cancellation_note text,
 CHECK((patron IS NULL AND prize=0 AND patron_accepted_at IS NULL) OR (patron IS NOT NULL AND patron NOT IN (proposer,invited) AND prize>0)),
 CHECK(state NOT IN ('autorisé','constaté') OR patron IS NULL OR patron_accepted_at IS NOT NULL),
 proposer_botte_used boolean NOT NULL DEFAULT false, invited_botte_used boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), ended_at timestamptz,
 CHECK(proposer_botte IS NULL OR proposer_botte IN ('varka-1','varka-2','cercle-argent-1','cercle-argent-2','deux-clefs-1','deux-clefs-2','gue-alren-1','gue-alren-2','six-mesures-1','six-mesures-2','capitaines-1','capitaines-2')),
 CHECK(invited_botte IS NULL OR invited_botte IN ('varka-1','varka-2','cercle-argent-1','cercle-argent-2','deux-clefs-1','deux-clefs-2','gue-alren-1','gue-alren-2','six-mesures-1','six-mesures-2','capitaines-1','capitaines-2')),
 CHECK(NOT proposer_botte_used OR (proposer_botte IS NOT NULL AND state='constaté')),
 CHECK(NOT invited_botte_used OR (invited_botte IS NOT NULL AND state='constaté')),
 CHECK(proposer<>invited), CHECK(winner IS NULL OR winner IN (proposer,invited)),
 CHECK(state NOT IN ('accepté','autorisé','constaté') OR accepted_at IS NOT NULL),
 CHECK(state NOT IN ('autorisé','constaté') OR (authorized_by IS NOT NULL AND authorization_note IS NOT NULL AND btrim(authorization_note)<>'')),
 CHECK(state<>'constaté' OR (resolved_by IS NOT NULL AND resolution IS NOT NULL AND btrim(resolution)<>'' AND ended_at IS NOT NULL)),
 CHECK(state='constaté' OR (resolved_by IS NULL AND resolution IS NULL AND winner IS NULL))
);
CREATE INDEX fencing_duel_proposer_v55 ON fencing_duels_v55(proposer,created_at);
CREATE INDEX fencing_duel_invited_v55 ON fencing_duels_v55(invited,created_at);

-- Réalisations distinctes et attestations indépendantes des demandes de grade.
CREATE TABLE fencing_realizations_v55 (
 id uuid PRIMARY KEY, person uuid NOT NULL REFERENCES people(id), school text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('pratique','transmission')),
 reference text NOT NULL CHECK(btrim(reference)<>''),
 reference_key text NOT NULL CHECK(btrim(reference_key)<>''),
 proof text NOT NULL CHECK(btrim(proof)<>''),
 state text NOT NULL DEFAULT 'demandée' CHECK(state IN ('demandée','attestée','refusée','retirée')),
 reviewer uuid REFERENCES accounts(id),
 reason text,
 created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz,
 UNIQUE(person,reference_key),
 CHECK((state IN ('demandée','retirée') AND reviewer IS NULL AND reason IS NULL) OR
 (state IN ('attestée','refusée') AND reviewer IS NOT NULL AND reason IS NOT NULL AND btrim(reason)<>'' AND decided_at IS NOT NULL))
);
CREATE TABLE fencing_grade_realizations_v55 (
 dossier uuid NOT NULL REFERENCES fencing_grades_v55(id),
 realization uuid NOT NULL REFERENCES fencing_realizations_v55(id),
 PRIMARY KEY(dossier,realization)
);
CREATE TABLE fencing_grade_reviews_v55 (
 dossier uuid NOT NULL REFERENCES fencing_grades_v55(id),
 reviewer uuid NOT NULL REFERENCES accounts(id),
 role text NOT NULL CHECK(role IN ('maître','régie')),
 decision text NOT NULL CHECK(decision IN ('reconnaître','refuser')),
 reason text NOT NULL CHECK(btrim(reason)<>''),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(dossier,reviewer)
);
CREATE INDEX fencing_realization_person_v55 ON fencing_realizations_v55(person,school,state);
CREATE INDEX fencing_realization_usage_v55 ON fencing_grade_realizations_v55(realization);
