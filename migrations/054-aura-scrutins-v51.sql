-- A poll remains statutory unless it has an explicit, homologated Aura policy.
CREATE TABLE aura_poll_policies (
  poll uuid PRIMARY KEY REFERENCES political_polls(id),
  quorum_numerator integer NOT NULL CHECK(quorum_numerator BETWEEN 0 AND 100),
  quorum_denominator integer NOT NULL CHECK(quorum_denominator BETWEEN 1 AND 100),
  majority_numerator integer NOT NULL CHECK(majority_numerator BETWEEN 1 AND 100),
  majority_denominator integer NOT NULL CHECK(majority_denominator BETWEEN 1 AND 100),
  strict_majority boolean NOT NULL DEFAULT true,
  show_totals boolean NOT NULL DEFAULT false,
  rule_version text NOT NULL CHECK(rule_version<>''),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(quorum_numerator<=quorum_denominator),
  CHECK(majority_numerator*2>=majority_denominator),
  CHECK(majority_numerator<=majority_denominator)
);
CREATE TABLE aura_ballots (
  poll uuid NOT NULL REFERENCES aura_poll_policies(poll),
  person uuid NOT NULL REFERENCES people(id),
  account uuid NOT NULL REFERENCES accounts(id),
  choice text NOT NULL CHECK(choice IN ('pour','contre','abstention')),
  units bigint NOT NULL CHECK(units>=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(poll,person), UNIQUE(poll,account),
  CHECK((choice='abstention')=(units=0))
);
CREATE TABLE aura_ballot_mises (
  reference uuid PRIMARY KEY,
  poll uuid NOT NULL,
  person uuid NOT NULL,
  choice text NOT NULL CHECK(choice IN ('pour','contre','abstention')),
  amount integer NOT NULL CHECK(amount>=0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK((choice='abstention')=(amount=0)),
  FOREIGN KEY(poll,person) REFERENCES aura_ballots(poll,person)
);
CREATE INDEX aura_ballot_mises_person ON aura_ballot_mises(poll,person,created_at);
CREATE TRIGGER aura_poll_policy_history BEFORE UPDATE OR DELETE ON aura_poll_policies
  FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TRIGGER aura_ballot_mises_history BEFORE UPDATE OR DELETE ON aura_ballot_mises
  FOR EACH ROW EXECUTE FUNCTION eco_immutable();
