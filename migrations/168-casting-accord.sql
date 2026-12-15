-- Une ancienne invitation reste soumise à confirmation jusqu’à une décision explicite.
ALTER TABLE invitations ADD COLUMN canonical_approved_by uuid REFERENCES accounts,
  ADD CONSTRAINT canonical_approval_role CHECK (canonical_approved_by IS NULL OR canonical_role IS NOT NULL);
