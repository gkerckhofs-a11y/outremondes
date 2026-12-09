ALTER TABLE collective_claims_v51 ADD COLUMN renewed_from uuid UNIQUE REFERENCES collective_claims_v51(id),
  ADD CONSTRAINT claim_renewal_distinct CHECK (renewed_from IS NULL OR renewed_from<>id);
