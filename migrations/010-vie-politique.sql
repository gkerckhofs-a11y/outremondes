CREATE TABLE political_seats (
  seat text PRIMARY KEY, chamber text NOT NULL CHECK (chamber IN ('lords','guildes')),
  holder uuid UNIQUE REFERENCES accounts, appointed_at timestamptz NOT NULL DEFAULT now()
);

-- The membership of each chamber is independent of the number of occupied seats.
INSERT INTO political_seats(seat,chamber) VALUES
  ('valdrenn','lords'),('varkhan','lords'),('sereim','lords'),('aelys','lords'),
  ('kryos','lords'),('ordan','lords'),('commerce','guildes'),('sciences','guildes'),('arts','guildes');

CREATE TABLE political_texts (
  id uuid PRIMARY KEY, kind text NOT NULL CHECK (kind IN ('alliance','loi')),
  author uuid NOT NULL REFERENCES accounts, title text NOT NULL, body text NOT NULL,
  first_house text REFERENCES houses, second_house text REFERENCES houses,
  previous uuid REFERENCES political_texts, version integer NOT NULL DEFAULT 1,
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  state text NOT NULL CHECK (state IN ('contrôle','débat','vote','ratifié','publié','signé','rejeté','remplacé')),
  created_at timestamptz NOT NULL DEFAULT now(), decision_at timestamptz,
  debate_until timestamptz, review_until timestamptz, reexamined boolean NOT NULL DEFAULT false,
  reason text NOT NULL DEFAULT '',
  CHECK ((kind='loi' AND first_house IS NULL AND second_house IS NULL) OR
    (kind='alliance' AND first_house IS NOT NULL AND second_house IS NOT NULL AND first_house<>second_house))
);
CREATE UNIQUE INDEX political_one_revision ON political_texts(previous) WHERE previous IS NOT NULL;
CREATE TABLE political_polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), document uuid NOT NULL REFERENCES political_texts,
  constituency text NOT NULL, round int NOT NULL DEFAULT 1,
  opens_at timestamptz NOT NULL DEFAULT now(), closes_at timestamptz NOT NULL,
  delegate uuid REFERENCES accounts, mandate_until timestamptz,
  result text CHECK (result IN ('adopté','rejeté','caduc')), signed_at timestamptz,
  signer uuid REFERENCES accounts, UNIQUE(document,constituency,round)
);
CREATE TABLE political_voters (
  poll uuid NOT NULL REFERENCES political_polls, seat text NOT NULL,
  account uuid REFERENCES accounts, ballot text CHECK (ballot IN ('pour','contre','abstention')),
  PRIMARY KEY(poll,seat), UNIQUE(poll,account)
);
CREATE TABLE political_messages (
  id uuid PRIMARY KEY, author uuid NOT NULL REFERENCES accounts,
  recipient uuid REFERENCES accounts, document uuid REFERENCES political_texts,
  forum text, title text NOT NULL, body text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(recipient,document,forum)=1)
);
CREATE INDEX political_inbox ON political_messages(recipient,created_at);
CREATE INDEX political_thread ON political_messages(document,created_at);
CREATE INDEX political_closure ON political_polls(closes_at) WHERE result IS NULL;

CREATE TABLE social_receptions (
  id uuid PRIMARY KEY, host uuid NOT NULL REFERENCES accounts, kind text NOT NULL,
  title text NOT NULL, invitation text NOT NULL, starts_at timestamptz NOT NULL,
  practical text NOT NULL DEFAULT '', cancelled boolean NOT NULL DEFAULT false
);
CREATE TABLE social_guests (
  reception uuid NOT NULL REFERENCES social_receptions, guest uuid NOT NULL REFERENCES accounts,
  reply text NOT NULL DEFAULT 'invité' CHECK (reply IN ('invité','accepté','décliné')),
  PRIMARY KEY(reception,guest)
);
CREATE TABLE social_blocks (
  owner uuid NOT NULL REFERENCES accounts, contact uuid NOT NULL REFERENCES accounts,
  PRIMARY KEY(owner,contact), CHECK(owner<>contact)
);
CREATE TABLE social_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message uuid NOT NULL REFERENCES political_messages,
  reporter uuid NOT NULL REFERENCES accounts, reason text NOT NULL, decision text, reviewer uuid REFERENCES accounts,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(message,reporter)
);
ALTER TABLE political_messages ADD COLUMN hidden boolean NOT NULL DEFAULT false;
CREATE TABLE political_petitions (
  id uuid PRIMARY KEY, author uuid NOT NULL REFERENCES accounts, title text NOT NULL, body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), document uuid UNIQUE REFERENCES political_texts
);
