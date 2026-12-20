CREATE TABLE nexus_reads (
 account uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
 item text NOT NULL, read_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(account,item)
);
CREATE TABLE nexus_follows (
 account uuid NOT NULL REFERENCES accounts ON DELETE CASCADE,
 person uuid NOT NULL REFERENCES people ON DELETE CASCADE,
 topic text NOT NULL, mode text NOT NULL CHECK(mode IN ('suivre','silence','retirer')),
 since timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(account,person,topic)
);
CREATE TABLE nexus_digest (
 account uuid PRIMARY KEY REFERENCES accounts ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false, next_at timestamptz NOT NULL,
 since timestamptz NOT NULL DEFAULT now()
);
-- Keep previous acknowledgements. A generic notice is posted in the same transaction as the letter.
INSERT INTO nexus_reads(account,item)
 SELECT m.recipient,'lettre/'||m.id FROM political_messages m
 JOIN notifications n ON n.account=m.recipient AND n.created_at=m.created_at
 WHERE n.seen AND n.body IN ('Une missive vous attend dans les Correspondances.',
 'Une missive confidentielle vous attend.','Une missive avec une pièce jointe d’échange vous attend dans les Correspondances.',
 'Une missive officielle de la Chancellerie vous attend.','Une nouvelle demande vous attend dans les Comptoirs professionnels.')
 ON CONFLICT DO NOTHING;
CREATE INDEX nexus_forum_time ON political_messages(forum,created_at) WHERE NOT hidden;
CREATE INDEX nexus_letters_time ON political_messages(recipient,created_at) WHERE NOT hidden;
CREATE INDEX nexus_unseen ON notifications(account,created_at) WHERE NOT seen;
