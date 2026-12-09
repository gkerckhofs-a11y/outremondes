CREATE TABLE collective_discoveries_v51 (
  expedition uuid PRIMARY KEY REFERENCES collective_missions_v51(expedition),
  world text NOT NULL REFERENCES fiefs(id),
  system_name text NOT NULL,
  kind text NOT NULL CHECK(kind IN ('monde','système')),
  dossier text NOT NULL,
  public_notice text NOT NULL,
  sciences_review text,
  gate_review text,
  recognized_at timestamptz,
  recognized_by uuid REFERENCES accounts(id),
  publication_requested_at timestamptz,
  published_at timestamptz
);
CREATE UNIQUE INDEX collective_first_world_v51 ON collective_discoveries_v51(world)
  WHERE recognized_at IS NOT NULL;
CREATE UNIQUE INDEX collective_first_system_v51 ON collective_discoveries_v51(lower(system_name))
  WHERE recognized_at IS NOT NULL AND kind='système';
