CREATE TABLE souffle_polls_v51 (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK(kind IN ('ordinaire','doctrine','conclave','trois-voix')),
  tradition text CHECK(tradition IN ('naera','eren','ilyr')),
  title text NOT NULL,
  text_version text NOT NULL,
  prepared_by uuid NOT NULL REFERENCES accounts(id),
  opened_at timestamptz,
  closes_at timestamptz,
  closed_at timestamptz,
  result jsonb,
  CHECK ((kind='trois-voix')=(tradition IS NULL)),
  CHECK (kind<>'conclave' OR tradition='naera'),
  CHECK ((opened_at IS NULL)=(closes_at IS NULL)),
  CHECK ((closed_at IS NULL)=(result IS NULL))
);
CREATE UNIQUE INDEX souffle_one_open_conclave_v51 ON souffle_polls_v51(kind)
  WHERE kind='conclave' AND opened_at IS NOT NULL AND closed_at IS NULL;

CREATE TABLE souffle_voters_v51 (
  poll uuid NOT NULL REFERENCES souffle_polls_v51(id),
  person uuid NOT NULL REFERENCES people(id),
  office uuid NOT NULL REFERENCES souffle_offices_v51(id),
  tradition text NOT NULL CHECK(tradition IN ('naera','eren','ilyr')),
  PRIMARY KEY(poll,person),
  UNIQUE(poll,office)
);
CREATE TABLE souffle_candidates_v51 (
  poll uuid NOT NULL REFERENCES souffle_polls_v51(id),
  person uuid NOT NULL REFERENCES people(id),
  name text NOT NULL,
  PRIMARY KEY(poll,person)
);
CREATE TABLE souffle_vote_stakes_v51 (
  id uuid PRIMARY KEY,
  poll uuid NOT NULL,
  person uuid NOT NULL,
  choice text NOT NULL,
  amount integer NOT NULL CHECK(amount>=0),
  CHECK((choice='abstention')=(amount=0)),
  FOREIGN KEY(poll,person) REFERENCES souffle_voters_v51(poll,person)
);
CREATE INDEX souffle_stakes_voter_v51 ON souffle_vote_stakes_v51(poll,person);
CREATE TRIGGER souffle_stakes_history_v51 BEFORE UPDATE OR DELETE ON souffle_vote_stakes_v51
  FOR EACH ROW EXECUTE FUNCTION eco_immutable();

CREATE TABLE souffle_assents_v51 (
  poll uuid NOT NULL REFERENCES souffle_polls_v51(id),
  tradition text NOT NULL CHECK(tradition IN ('naera','eren','ilyr')),
  person uuid NOT NULL,
  assented_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(poll,tradition),
  FOREIGN KEY(poll,person) REFERENCES souffle_voters_v51(poll,person)
);
