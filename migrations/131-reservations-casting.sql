ALTER TABLE invitations
  ADD COLUMN canonical_role uuid REFERENCES dynasty_roles(candidate),
  ADD COLUMN canonical_accepted_at timestamptz,
  ADD CONSTRAINT canonical_invitation_recipient CHECK (
    (canonical_role IS NOT NULL OR canonical_accepted_at IS NULL)
    AND (canonical_role IS NULL OR (email IS NOT NULL AND proposed_job IS NULL AND proposed_mandate IS NULL))
  );

-- Expired rows are revoked under the same reservation locks before a new link is issued.
CREATE UNIQUE INDEX canonical_invitation_role_once ON invitations(canonical_role)
  WHERE canonical_role IS NOT NULL AND NOT revoked AND used_by IS NULL;
CREATE UNIQUE INDEX canonical_invitation_email_once ON invitations(email)
  WHERE canonical_role IS NOT NULL AND NOT revoked AND used_by IS NULL;

CREATE UNIQUE INDEX one_designated_house_administrator ON mandates(scope)
  WHERE role='administration-maison';
