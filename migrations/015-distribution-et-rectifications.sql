-- Distribution volontaire de scène et historique des décisions postérieures.
CREATE TABLE gn_roles (id uuid PRIMARY KEY,event uuid NOT NULL REFERENCES gn_events,participant uuid NOT NULL REFERENCES accounts,author uuid NOT NULL REFERENCES accounts,kind text NOT NULL CHECK(kind IN ('rôle secondaire','identité masquée')),name text NOT NULL,brief text NOT NULL,state text NOT NULL DEFAULT 'proposé' CHECK(state IN ('proposé','accepté','retiré')));
CREATE UNIQUE INDEX gn_role_in_play ON gn_roles(event,participant) WHERE state IN ('proposé','accepté');
CREATE TABLE gn_fact_reviews (
 mission uuid REFERENCES gn_facts, revision int CHECK(revision>0), registrar uuid NOT NULL REFERENCES accounts,
 decision text NOT NULL CHECK(decision IN ('précision','retirer du plateau','réexamen')), reason text NOT NULL,
 prior_evidence text NOT NULL, amendment text NOT NULL, impact jsonb NOT NULL,
 written_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(mission,revision)
);
