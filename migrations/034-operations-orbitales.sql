-- A missing orbital seat denotes a land formation, including all historical groups.
ALTER TABLE war_groups ADD COLUMN orbital boolean NOT NULL DEFAULT false,
  ADD COLUMN orbit text,
  ADD CHECK ((orbital AND place IS NULL) OR (NOT orbital AND orbit IS NULL)),
  ADD UNIQUE(orbit) DEFERRABLE INITIALLY DEFERRED;
ALTER TABLE war_caps ADD COLUMN squadrons integer NOT NULL DEFAULT 0 CHECK(squadrons>=0);
DO $$
DECLARE slot_check name;
BEGIN
  SELECT conname INTO STRICT slot_check FROM pg_constraint
   WHERE conrelid='eco_projects'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%recruit_slot%';
  EXECUTE format('ALTER TABLE eco_projects DROP CONSTRAINT %I',slot_check);
END $$;
ALTER TABLE eco_projects DROP CONSTRAINT eco_projects_task_check,
  ADD CHECK(task IN ('réparer','entrepôt','légion','fortification','établissement','chantier naval','escadre')),
  ADD CHECK(recruit_slot IS NULL OR (recruit_slot BETWEEN 1 AND 3 AND task IN ('légion','escadre')));
DROP INDEX war_recruit_slot;
CREATE UNIQUE INDEX war_recruit_slot ON eco_projects(cycle,fief,task,recruit_slot)
  WHERE recruit_slot IS NOT NULL AND state IN ('préparé','exécuté');
ALTER TABLE eco_buildings DROP CONSTRAINT eco_buildings_kind_check,
  ADD CHECK(kind IN ('entrepôt','fortification','exploitation','chantier naval'));
ALTER TABLE individual_module_settings DROP CONSTRAINT individual_module_settings_module_check,
  ADD CHECK(module IN ('distribution','pa','lettres','possessions','voyages','exploration','fiscalité','cohortes','renseignement','gloire','orbite'));
ALTER TABLE individual_cycle_modules DROP CONSTRAINT individual_cycle_modules_module_check,
  ADD CHECK(module IN ('distribution','pa','lettres','possessions','voyages','exploration','fiscalité','cohortes','renseignement','gloire','orbite'));
CREATE TABLE war_orbit_control (system text PRIMARY KEY, holder text NOT NULL REFERENCES houses);
CREATE TABLE war_passages (
  cycle integer REFERENCES eco_cycles, army text REFERENCES war_groups, origin text NOT NULL, destination text NOT NULL,
  depot text NOT NULL REFERENCES fiefs, registrar uuid NOT NULL REFERENCES accounts, active boolean NOT NULL,
  PRIMARY KEY(cycle,army), CHECK(origin<>destination)
);
CREATE TABLE war_transit_rights (
  cycle integer REFERENCES eco_cycles, system text NOT NULL, grantor text REFERENCES houses,
  grantee text REFERENCES houses, active boolean NOT NULL, signer uuid NOT NULL REFERENCES accounts,
  PRIMARY KEY(cycle,system,grantor,grantee), CHECK(grantor<>grantee)
);
CREATE TABLE war_blockades (
  cycle integer REFERENCES eco_cycles, fief text REFERENCES fiefs, army text NOT NULL REFERENCES war_groups,
  house text NOT NULL REFERENCES houses, PRIMARY KEY(cycle,fief), UNIQUE(cycle,army)
);
