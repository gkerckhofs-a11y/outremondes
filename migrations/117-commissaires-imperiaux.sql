CREATE TABLE imperial_commissions (
  id uuid PRIMARY KEY,
  house text NOT NULL REFERENCES houses,
  candidate uuid NOT NULL REFERENCES people,
  candidate_account uuid NOT NULL REFERENCES accounts,
  proposer uuid NOT NULL REFERENCES imperial_appointments,
  reference_office text NOT NULL CHECK (reference_office IN ('chancelier','argentier','marechal','heraut','passages')),
  mission text NOT NULL,
  starts_on date,
  ends_on date,
  created_at timestamptz NOT NULL DEFAULT now(),
  accepted_at timestamptz,
  published_at timestamptz,
  published_by uuid REFERENCES imperial_appointments,
  reference_appointment uuid REFERENCES imperial_appointments,
  effective_at timestamptz,
  expires_at timestamptz,
  closed_at timestamptz,
  closure text CHECK (closure IN ('refus','retrait','démission','échéance','décès')),
  CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on),
  CHECK ((closed_at IS NULL) = (closure IS NULL)),
  CHECK ((published_at IS NULL) = (published_by IS NULL) AND (published_at IS NULL) = (effective_at IS NULL)),
  CHECK ((published_at IS NULL) = (reference_appointment IS NULL)),
  CHECK (published_at IS NULL OR accepted_at IS NOT NULL),
  CHECK (expires_at IS NULL OR expires_at > effective_at)
);
CREATE UNIQUE INDEX imperial_commissions_house_occupied ON imperial_commissions(house)
  WHERE published_at IS NOT NULL AND closed_at IS NULL;

CREATE TABLE imperial_commission_opinions (
  commission uuid NOT NULL REFERENCES imperial_commissions,
  signer uuid NOT NULL REFERENCES people,
  appointment uuid NOT NULL REFERENCES imperial_appointments,
  approved boolean NOT NULL,
  reason text,
  signed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (commission, signer),
  CHECK (approved OR coalesce(length(reason),0) > 0)
);

CREATE TABLE imperial_commission_reviews (
  id uuid PRIMARY KEY,
  commission uuid NOT NULL REFERENCES imperial_commissions,
  author uuid NOT NULL REFERENCES people,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  response text,
  responded_by uuid REFERENCES imperial_appointments,
  responded_at timestamptz,
  CHECK ((response IS NULL) = (responded_by IS NULL) AND (response IS NULL) = (responded_at IS NULL))
);
CREATE UNIQUE INDEX imperial_commission_review_open ON imperial_commission_reviews(commission, author)
  WHERE responded_at IS NULL;
