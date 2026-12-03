CREATE TABLE civil_locations (
  person uuid PRIMARY KEY REFERENCES people,
  initial_world text NOT NULL REFERENCES fiefs,
  world text NOT NULL REFERENCES fiefs,
  placed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

CREATE TABLE civil_journeys (
  id uuid PRIMARY KEY,
  person uuid NOT NULL REFERENCES civil_locations(person),
  origin text NOT NULL REFERENCES fiefs,
  destination text NOT NULL REFERENCES fiefs,
  route text[] NOT NULL CHECK (cardinality(route)>0),
  fare integer NOT NULL CHECK (fare>0),
  minutes integer NOT NULL CHECK (minutes>0),
  payer_choice text NOT NULL,
  payer text NOT NULL CHECK (payer ~ '^(personne|maison|guilde):.+'),
  quote_cycle integer NOT NULL REFERENCES eco_cycles,
  quote_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  quote_expires_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'devis' CHECK (state IN ('devis','en cours','arrivé','annulé')),
  departure_cycle integer REFERENCES eco_cycles,
  departed_at timestamptz,
  arrives_at timestamptz,
  settled_cycle integer REFERENCES eco_cycles,
  settled_at timestamptz,
  CHECK (origin<>destination),
  CHECK (quote_expires_at>quote_at),
  CHECK (num_nonnulls(departure_cycle,departed_at,arrives_at) IN (0,3)),
  CHECK (arrives_at>departed_at),
  CHECK (state NOT IN ('en cours','arrivé') OR departed_at IS NOT NULL),
  CHECK (state<>'devis' OR departed_at IS NULL),
  CHECK ((state IN ('arrivé','annulé'))=(settled_at IS NOT NULL)),
  CHECK (settled_cycle IS NULL OR settled_at IS NOT NULL)
);
CREATE UNIQUE INDEX civil_journeys_one_active ON civil_journeys(person) WHERE state='en cours';
CREATE INDEX civil_journeys_arrival ON civil_journeys(arrives_at,id) WHERE state='en cours';
CREATE INDEX civil_journeys_person ON civil_journeys(person,quote_at DESC);
