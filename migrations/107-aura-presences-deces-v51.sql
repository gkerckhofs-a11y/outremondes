ALTER TABLE aura_meeting_claims DROP CONSTRAINT aura_meeting_claims_state_check;
ALTER TABLE aura_meeting_claims ADD CONSTRAINT aura_meeting_claims_state_check
  CHECK (state IN ('provisional','rewarded','capped','forfeited'));
