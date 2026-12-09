CREATE TABLE atlas_frontiers_v51 (
  fief text PRIMARY KEY REFERENCES welcome_worlds(fief),
  purpose text NOT NULL CHECK(purpose IN ('accueil','expansion'))
);

CREATE FUNCTION atlas_accueil_v51(world text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT NOT EXISTS(SELECT 1 FROM atlas_visibility_settings_v51 WHERE enabled)
    OR NOT EXISTS(SELECT 1 FROM atlas_frontiers_v51 WHERE fief=world AND purpose='expansion')
$$;
