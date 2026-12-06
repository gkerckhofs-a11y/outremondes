-- Older cycles retain their original reports. Their historical public frames are unknown.
ALTER TABLE war_freezes
  ADD COLUMN public_departure jsonb CHECK (jsonb_typeof(public_departure) = 'array'),
  ADD COLUMN public_arrival jsonb CHECK (jsonb_typeof(public_arrival) = 'array');
