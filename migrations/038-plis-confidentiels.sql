CREATE TABLE war_covers (
  person uuid PRIMARY KEY REFERENCES people, signature text NOT NULL CHECK(length(btrim(signature)) BETWEEN 2 AND 80)
);
CREATE UNIQUE INDEX war_covers_signature ON war_covers(lower(signature));
CREATE TABLE war_dispatches (
  message uuid PRIMARY KEY REFERENCES political_messages, mission uuid NOT NULL REFERENCES war_intelligence,
  recipient uuid NOT NULL REFERENCES people, signature text, UNIQUE(mission,recipient)
);
CREATE TABLE war_dispatch_blocks (
  recipient uuid REFERENCES people, agent uuid REFERENCES people, PRIMARY KEY(recipient,agent)
);
CREATE TABLE corsair_notices (
  journey uuid REFERENCES corsair_incidents, person uuid REFERENCES people, chapter text NOT NULL, company text NOT NULL,
  body text NOT NULL, sent_at timestamptz NOT NULL DEFAULT statement_timestamp(),PRIMARY KEY(journey,person,chapter)
);
