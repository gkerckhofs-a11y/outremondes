-- A deliberately unconfigured projection: policy and publication require explicit review.
CREATE TABLE aura_radiance_policies (
  version text PRIMARY KEY CHECK(version ~ '^[A-Za-z0-9_.-]{1,60}$'),
  thresholds integer[] NOT NULL CHECK(array_length(thresholds,1)=5 AND array_lower(thresholds,1)=1
    AND thresholds[1]>0 AND thresholds[1]<thresholds[2]
    AND thresholds[2]<thresholds[3] AND thresholds[3]<thresholds[4]
    AND thresholds[4]<thresholds[5]),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE aura_radiance_batches (
  cycle integer PRIMARY KEY REFERENCES eco_cycles(number),
  policy_version text NOT NULL REFERENCES aura_radiance_policies(version),
  published_at timestamptz NOT NULL DEFAULT now()
);
-- The published category is an historical record and cannot be revised in place.
CREATE FUNCTION prevent_aura_radiance_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Une publication de rayonnement est immuable.';
END $$;
CREATE TRIGGER aura_radiance_policy_immutable BEFORE UPDATE OR DELETE ON aura_radiance_policies
  FOR EACH ROW EXECUTE FUNCTION prevent_aura_radiance_edit();
CREATE TRIGGER aura_radiance_batch_immutable BEFORE UPDATE OR DELETE ON aura_radiance_batches
  FOR EACH ROW EXECUTE FUNCTION prevent_aura_radiance_edit();
CREATE TRIGGER aura_snapshot_immutable BEFORE UPDATE OR DELETE ON aura_snapshots
  FOR EACH ROW EXECUTE FUNCTION prevent_aura_radiance_edit();
