CREATE TABLE aura_meeting_requests_v51 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event uuid NOT NULL REFERENCES gn_events(event),
  revision integer NOT NULL CHECK (revision > 0),
  requester uuid NOT NULL REFERENCES accounts(id),
  purpose text NOT NULL CHECK (length(trim(purpose)) BETWEEN 1 AND 2000),
  requested_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  approved_by uuid REFERENCES accounts(id),
  CHECK ((approved_at IS NULL) = (approved_by IS NULL))
);
CREATE UNIQUE INDEX aura_meeting_request_pending_v51
  ON aura_meeting_requests_v51(event,revision) WHERE approved_at IS NULL;

ALTER TABLE aura_meeting_seals ADD COLUMN approval uuid
  REFERENCES aura_meeting_requests_v51(id) DEFERRABLE INITIALLY DEFERRED;
