CREATE TABLE approved_registrations (
  email text PRIMARY KEY,
  approved_by uuid NOT NULL REFERENCES accounts(id),
  approved_at timestamptz NOT NULL DEFAULT now(),
  CHECK (email = lower(email))
);
