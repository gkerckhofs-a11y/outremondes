-- Opt-in recipe only. Existing titles, published dossiers, military sites and reservations stay visible.
CREATE TABLE atlas_visibility_v51 (
  fief text PRIMARY KEY REFERENCES fiefs(id),
  selected_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE atlas_visibility_settings_v51 (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  enabled boolean NOT NULL DEFAULT false,
  rules text NOT NULL DEFAULT 'V5.1-recette'
);
INSERT INTO atlas_visibility_settings_v51(singleton,enabled) VALUES(true,false);

CREATE FUNCTION atlas_visible_v51(world text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT NOT EXISTS(SELECT 1 FROM atlas_visibility_settings_v51 WHERE enabled)
    OR EXISTS(SELECT 1 FROM atlas_visibility_v51 WHERE fief=world)
    OR EXISTS(SELECT 1 FROM fiefs f WHERE f.id=world AND (
      f.holder IS NOT NULL OR f.controller IS NOT NULL
      OR EXISTS(SELECT 1 FROM world_reservations r WHERE r.fief=f.id AND r.status IN ('active','héritée'))
      OR EXISTS(SELECT 1 FROM world_editions e WHERE e.fief=f.id AND e.status='publié')
      OR EXISTS(SELECT 1 FROM war_sites s WHERE s.fief=f.id)
      OR EXISTS(SELECT 1 FROM welcome_worlds w JOIN atlas_reviews ar ON ar.asset='p/'||w.fief AND ar.approved
        WHERE w.fief=f.id AND w.published)
    ))
$$;
