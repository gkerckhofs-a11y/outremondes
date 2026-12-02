-- All commercial records are sandbox records. The test control has no production switch.
CREATE TABLE eco_published_reports (cycle int REFERENCES eco_cycles, step text CHECK(step IN ('ouvrir','publier')), report jsonb NOT NULL, PRIMARY KEY(cycle,step));
CREATE TABLE pass_control (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton), sales boolean NOT NULL, changed_by uuid REFERENCES accounts, changed_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE pass_decisions (
 id uuid PRIMARY KEY, house text NOT NULL REFERENCES houses, author uuid NOT NULL REFERENCES accounts, mode text NOT NULL CHECK(mode IN ('Expansion','Conservation')),
 proposed timestamptz NOT NULL DEFAULT now(), closes timestamptz NOT NULL DEFAULT now()+interval '3 days', result text CHECK(result IN ('adopté','rejeté')));
CREATE UNIQUE INDEX pass_open_poll ON pass_decisions(house) WHERE result IS NULL;
CREATE TABLE pass_ballots (decision uuid REFERENCES pass_decisions, account uuid REFERENCES accounts, ballot text CHECK(ballot IN ('pour','contre','abstention')), PRIMARY KEY(decision,account));
CREATE TABLE pass_orders (
 id uuid PRIMARY KEY, house text NOT NULL REFERENCES houses, payer uuid NOT NULL REFERENCES accounts, decision uuid NOT NULL REFERENCES pass_decisions,
 offer text NOT NULL, terms text NOT NULL, cents int NOT NULL CHECK(cents>=0), currency text NOT NULL CHECK(currency='EUR'), anchor timestamptz NOT NULL,
 target_cycle int NOT NULL CHECK(target_cycle>0), terms_text text NOT NULL, agreed timestamptz NOT NULL DEFAULT now(), expires timestamptz NOT NULL, state text NOT NULL CHECK(state IN ('en attente','actif','arrêté','expiré')), seq int NOT NULL DEFAULT 0, cancelled timestamptz, stop_reason text NOT NULL DEFAULT '');
CREATE UNIQUE INDEX pass_one_subscription ON pass_orders(house) WHERE state IN ('en attente','actif');
CREATE TABLE pass_periods (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), house text NOT NULL REFERENCES houses, subscription uuid REFERENCES pass_orders, installment int,
 starts timestamptz NOT NULL, ends timestamptz NOT NULL CHECK(ends>starts), recorded timestamptz NOT NULL DEFAULT now(), revoked timestamptz,
 issuer uuid REFERENCES accounts, reason text NOT NULL DEFAULT '', CHECK((subscription IS NULL)=(installment IS NULL)), UNIQUE(subscription,installment));
CREATE INDEX pass_dates ON pass_periods(house,starts,ends);
CREATE TABLE pass_receipts (event_id uuid PRIMARY KEY, subscription uuid, digest text NOT NULL, serial int NOT NULL, kind text NOT NULL, outcome text NOT NULL, house_ref text NOT NULL, currency text NOT NULL,
 cents int NOT NULL, installment int NOT NULL, created timestamptz NOT NULL DEFAULT now());
CREATE TABLE pass_receipt_conflicts(event_id uuid NOT NULL REFERENCES pass_receipts, digest text NOT NULL, created timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(event_id,digest));
CREATE TABLE pass_modes (cycle int NOT NULL REFERENCES eco_cycles, house text NOT NULL REFERENCES houses, mode text NOT NULL, decision uuid REFERENCES pass_decisions, entitlement uuid REFERENCES pass_periods, PRIMARY KEY(cycle,house));
CREATE TABLE pass_tickets (id uuid PRIMARY KEY, customer uuid NOT NULL REFERENCES accounts, subject text NOT NULL, body text NOT NULL, answer text NOT NULL DEFAULT '', handler uuid REFERENCES accounts,created timestamptz NOT NULL DEFAULT now());
CREATE TABLE pass_partners (id uuid PRIMARY KEY, label text NOT NULL, seller text NOT NULL, url text NOT NULL, terms_url text NOT NULL, help_url text NOT NULL,
 category text NOT NULL CHECK(category IN ('Livre imprimé','Armoiries','Accessoire de cour')), price_note text NOT NULL, available boolean NOT NULL DEFAULT false, reviewed_by uuid NOT NULL REFERENCES accounts, edition int NOT NULL DEFAULT 1);
CREATE TABLE pass_admin_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor uuid NOT NULL REFERENCES accounts,operation text NOT NULL,source text NOT NULL,created timestamptz NOT NULL DEFAULT now());
