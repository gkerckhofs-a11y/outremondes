ALTER TABLE frontier_charters_v51 DROP CONSTRAINT frontier_charters_v51_world_fkey,
  ADD FOREIGN KEY (world) REFERENCES fiefs(id),
  ADD COLUMN discovery uuid REFERENCES collective_discoveries_v51(expedition);

CREATE OR REPLACE FUNCTION atlas_accueil_v51(world text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT NOT EXISTS(SELECT FROM frontier_charters_v51 c WHERE c.world=$1 AND c.discovery IS NOT NULL AND c.enabled)
    AND (NOT EXISTS(SELECT FROM atlas_visibility_settings_v51 WHERE enabled)
      OR NOT EXISTS(SELECT FROM atlas_frontiers_v51 WHERE fief=$1 AND purpose='expansion'))
$$;

-- A charter preserves the world's catalogue profile and grants neither title nor production.
CREATE VIEW frontier_battle_charters_v51 AS
SELECT c.world,c.source,c.discovery,w.profile
FROM frontier_charters_v51 c JOIN welcome_worlds w ON w.fief=c.world
WHERE c.enabled AND (
  c.discovery IS NULL AND w.opening='ouvert' AND NOT atlas_accueil_v51(c.world) AND atlas_visible_v51(c.world)
  OR EXISTS(SELECT FROM collective_discoveries_v51 d WHERE d.expedition=c.discovery
    AND d.world=c.world AND d.recognized_at IS NOT NULL AND d.published_at IS NOT NULL)
);
