CREATE TABLE frontier_charters_v51 (
  world text PRIMARY KEY REFERENCES atlas_frontiers_v51(fief),
  source text NOT NULL CHECK(btrim(source)<>''),
  approved_by uuid NOT NULL REFERENCES accounts(id),
  enabled boolean NOT NULL DEFAULT true
);

CREATE TABLE frontier_colonies_v51 (
  id text PRIMARY KEY,
  world text NOT NULL REFERENCES frontier_charters_v51(world),
  house text NOT NULL REFERENCES houses(id),
  army text NOT NULL REFERENCES war_groups(id),
  depot text NOT NULL REFERENCES fiefs(id) CHECK(depot<>world),
  requested_cycle integer NOT NULL REFERENCES eco_cycles(number),
  requested_by uuid NOT NULL REFERENCES accounts(id),
  charter text NOT NULL CHECK(btrim(charter)<>''),
  state text NOT NULL DEFAULT 'préparée' CHECK(state IN ('préparée','chantier','retirée','investie')),
  captured_cycle integer REFERENCES eco_cycles(number),
  invested_cycle integer REFERENCES eco_cycles(number),
  CHECK(state<>'chantier' OR captured_cycle IS NOT NULL),
  CHECK((state='investie')=(invested_cycle IS NOT NULL)),
  CHECK(invested_cycle IS NULL OR invested_cycle>captured_cycle)
);
CREATE UNIQUE INDEX frontier_colony_live_world ON frontier_colonies_v51(world) WHERE state='chantier';
CREATE UNIQUE INDEX frontier_colony_preparation ON frontier_colonies_v51(requested_cycle,army) WHERE state='préparée';
