CREATE TABLE souffle_donation_pledges_v51 (
  id uuid PRIMARY KEY,
  treasury uuid NOT NULL REFERENCES souffle_treasuries_v51(id),
  donor uuid NOT NULL REFERENCES people(id),
  asset text NOT NULL CHECK(asset IN ('C','V','A','N')),
  units integer NOT NULL CHECK(units BETWEEN 1 AND 1000000),
  depot text REFERENCES fiefs(id),
  starts_cycle integer NOT NULL CHECK(starts_cycle>0),
  ends_cycle integer NOT NULL CHECK(ends_cycle>=starts_cycle),
  state text NOT NULL DEFAULT 'proposé' CHECK(state IN ('proposé','signé','retiré')),
  signed_by uuid REFERENCES accounts(id),
  signed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK((asset='C')=(depot IS NULL)),
  CHECK(state<>'signé' OR (signed_by IS NOT NULL AND signed_at IS NOT NULL))
);
CREATE TABLE souffle_pledge_installments_v51 (
  pledge uuid NOT NULL REFERENCES souffle_donation_pledges_v51(id),
  cycle integer NOT NULL REFERENCES eco_cycles(number),
  paid boolean NOT NULL,
  operation text UNIQUE REFERENCES eco_operations(id),
  PRIMARY KEY(pledge,cycle),
  CHECK(paid=(operation IS NOT NULL))
);
