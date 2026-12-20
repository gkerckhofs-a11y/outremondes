CREATE TABLE player_drafts(
 account uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
 sheet jsonb NOT NULL DEFAULT '{}', revision integer NOT NULL DEFAULT 1,
 seeking boolean NOT NULL DEFAULT false
);
CREATE TABLE recruitment_mail(
 account uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
 event_key text NOT NULL, kind text NOT NULL, house text NOT NULL REFERENCES houses,
 application uuid REFERENCES applications ON DELETE CASCADE,
 due timestamptz NOT NULL DEFAULT now(), attempts int NOT NULL DEFAULT 0,
 finished timestamptz, PRIMARY KEY(account,event_key)
);
CREATE INDEX recruitment_mail_due ON recruitment_mail(due) WHERE finished IS NULL;
ALTER TABLE applications ADD COLUMN recruiter_offer boolean NOT NULL DEFAULT false;
