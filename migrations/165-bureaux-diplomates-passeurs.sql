-- Letters of representation are documents, not grants in mandates or political_polls.
CREATE TABLE diplomatic_credentials_v64 (
  id uuid PRIMARY KEY,
  house text NOT NULL REFERENCES houses,
  partner text NOT NULL REFERENCES houses CHECK(partner<>house),
  holder uuid NOT NULL REFERENCES people,
  holder_account uuid NOT NULL REFERENCES accounts,
  holder_name text NOT NULL,
  issuer uuid NOT NULL REFERENCES people,
  issuer_account uuid NOT NULL REFERENCES accounts,
  issuer_name text NOT NULL,
  subject text NOT NULL CHECK(char_length(btrim(subject)) BETWEEN 1 AND 140),
  instructions text NOT NULL CHECK(char_length(btrim(instructions)) BETWEEN 1 AND 4000),
  issued_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  until_at timestamptz NOT NULL CHECK(until_at>issued_at),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES accounts,
  CHECK((revoked_at IS NULL)=(revoked_by IS NULL))
);
CREATE INDEX diplomatic_credentials_house_v64 ON diplomatic_credentials_v64(house,issued_at DESC);
CREATE INDEX diplomatic_credentials_holder_v64 ON diplomatic_credentials_v64(holder,holder_account);
-- An advisory notice: it never creates a journey, a booking or a financial commitment.
CREATE TABLE passage_notices_v64 (
  id uuid PRIMARY KEY,
  author uuid NOT NULL REFERENCES people,
  author_account uuid NOT NULL REFERENCES accounts,
  house text NOT NULL REFERENCES houses,
  author_name text NOT NULL,
  recipient uuid REFERENCES people,
  recipient_account uuid REFERENCES accounts,
  recipient_house text REFERENCES houses,
  recipient_name text,
  cycle integer NOT NULL REFERENCES eco_cycles,
  origin text NOT NULL REFERENCES fiefs,
  destination text NOT NULL REFERENCES fiefs CHECK(destination<>origin),
  route text[] NOT NULL CHECK(cardinality(route)>0),
  note text NOT NULL CHECK(char_length(note)<=1000),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  withdrawn_at timestamptz,
  CHECK(num_nonnulls(recipient,recipient_account,recipient_house,recipient_name) IN (0,4)),
  CHECK(recipient IS NULL OR recipient<>author)
);
CREATE INDEX passage_notices_author_v64 ON passage_notices_v64(author,author_account);
CREATE INDEX passage_notices_cycle_v64 ON passage_notices_v64(cycle,created_at DESC);
