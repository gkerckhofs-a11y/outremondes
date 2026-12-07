CREATE TABLE complainte_catalogue (
  work uuid PRIMARY KEY REFERENCES works, composed integer, evoked integer,
  origin text, themes text[] NOT NULL DEFAULT '{}', collections text[] NOT NULL DEFAULT '{}'
);
CREATE TABLE rumor_signatures (
  person uuid PRIMARY KEY REFERENCES people, pseudonym text NOT NULL CHECK(length(pseudonym) BETWEEN 2 AND 64)
);
CREATE UNIQUE INDEX rumor_signature_unique ON rumor_signatures(lower(pseudonym));
CREATE TABLE rumor_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), person uuid NOT NULL REFERENCES rumor_signatures(person),
  body text NOT NULL CHECK(length(body) BETWEEN 5 AND 1800), state text NOT NULL DEFAULT 'soumis'
    CHECK(state IN ('soumis','publié','retiré')), published_at timestamptz
);
CREATE TABLE premium_policies (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, offer text NOT NULL CHECK(offer IN ('maison','individuel')),
  cycle integer NOT NULL CHECK(cycle>0), offered boolean NOT NULL, actor uuid REFERENCES accounts, reason text NOT NULL
);
CREATE TABLE premium_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), offer text NOT NULL CHECK(offer IN ('maison','individuel')),
  holder text NOT NULL, starts integer NOT NULL, ends integer CHECK(ends>=starts), actor uuid REFERENCES accounts, reason text NOT NULL
);
CREATE TABLE individual_auctions (
 id uuid PRIMARY KEY, cycle integer NOT NULL REFERENCES eco_cycles, seller uuid NOT NULL REFERENCES people,
 broker uuid NOT NULL REFERENCES people, item uuid NOT NULL REFERENCES possessions, label text NOT NULL,
 minimum integer NOT NULL CHECK(minimum>0), commission integer NOT NULL CHECK(commission BETWEEN 0 AND 100),
 bidder uuid REFERENCES people, price integer NOT NULL DEFAULT 0, deadline timestamptz NOT NULL,
 state text NOT NULL CHECK(state IN ('proposée','ouverte','close','annulée'))
);
CREATE TABLE imperial_dispatches (
 id uuid PRIMARY KEY, title text NOT NULL, body text NOT NULL, publish_at timestamptz NOT NULL,
 withdrawn boolean NOT NULL DEFAULT false, author uuid NOT NULL REFERENCES accounts
);
CREATE TABLE operating_costs (
 id uuid PRIMARY KEY, period date NOT NULL, currency text NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 minor_units bigint NOT NULL CHECK(minor_units>=0), source text NOT NULL,
 recorded_by uuid NOT NULL REFERENCES accounts, recorded_at timestamptz NOT NULL DEFAULT now()
);
