CREATE TABLE fiscal_imperial_terms (
  document uuid PRIMARY KEY REFERENCES political_texts, first_cycle integer UNIQUE NOT NULL CHECK(first_cycle>0),
  last_cycle integer CHECK(last_cycle>=first_cycle), rate integer NOT NULL CHECK(rate BETWEEN 0 AND 20),
  clause text NOT NULL, registrar uuid NOT NULL REFERENCES accounts
);
CREATE TABLE fiscal_tribute_terms (
  vassal text NOT NULL, homage integer NOT NULL, clause text NOT NULL, first_cycle integer NOT NULL CHECK(first_cycle>0),
  last_cycle integer NOT NULL CHECK(last_cycle>=first_cycle), due integer NOT NULL CHECK(due>0),
  same_obligation boolean NOT NULL, registrar uuid NOT NULL REFERENCES accounts,
  PRIMARY KEY(vassal,homage,clause), FOREIGN KEY(vassal,homage) REFERENCES homages
);
CREATE TABLE fiscal_tribute_receipts (
  cycle integer REFERENCES eco_cycles, vassal text, homage integer, clause text, liege text NOT NULL REFERENCES houses,
  due integer NOT NULL, matched integer NOT NULL, paid integer NOT NULL, shortfall integer NOT NULL,
  operation text NOT NULL UNIQUE REFERENCES eco_operations, PRIMARY KEY(cycle,vassal,homage,clause),
  FOREIGN KEY(vassal,homage,clause) REFERENCES fiscal_tribute_terms, CHECK(due=matched+paid+shortfall AND least(matched,paid,shortfall)>=0)
);
