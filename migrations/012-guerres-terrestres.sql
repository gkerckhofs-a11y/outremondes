-- Optional isolated land campaign. No forces, rights or resources are created by migration.
CREATE TABLE war_sites (fief text PRIMARY KEY REFERENCES fiefs, source text NOT NULL CHECK(btrim(source)<>''));
CREATE TABLE war_caps (house text PRIMARY KEY REFERENCES houses, maximum integer NOT NULL CHECK(maximum>=0));
CREATE TABLE war_groups (
  id text PRIMARY KEY, house text NOT NULL REFERENCES houses, place text REFERENCES war_sites,
  depot text NOT NULL REFERENCES war_sites, UNIQUE(place) DEFERRABLE INITIALLY DEFERRED
);
CREATE TABLE war_units (
  id text PRIMARY KEY, army text NOT NULL REFERENCES war_groups, born integer NOT NULL REFERENCES eco_cycles,
  source text UNIQUE NOT NULL, arrears int NOT NULL DEFAULT 0 CHECK(arrears BETWEEN 0 AND 2),
  paid_at integer REFERENCES eco_cycles, retired text
);
CREATE INDEX war_units_group ON war_units(army) WHERE retired IS NULL;
CREATE TABLE war_warrants (
  cycle integer REFERENCES eco_cycles, house text REFERENCES houses, decision text NOT NULL CHECK(btrim(decision)<>''), credits integer NOT NULL CHECK(credits>=0),
  registrar uuid NOT NULL REFERENCES accounts, revision integer NOT NULL DEFAULT 1, active boolean NOT NULL DEFAULT true, PRIMARY KEY(cycle,house)
);
CREATE TABLE war_commands (
  cycle integer REFERENCES eco_cycles, army text REFERENCES war_groups, officer uuid REFERENCES accounts, deputy uuid REFERENCES accounts,
  revision integer NOT NULL DEFAULT 1, PRIMARY KEY(cycle,army), CHECK(officer IS DISTINCT FROM deputy OR officer IS NULL)
);
CREATE TABLE war_orders (
  cycle integer REFERENCES eco_cycles, army text REFERENCES war_groups, revision integer NOT NULL CHECK(revision>0), issuer uuid NOT NULL REFERENCES accounts,
  command_revision integer NOT NULL, warrant_revision integer NOT NULL, instructions jsonb NOT NULL, priority integer NOT NULL CHECK(priority BETWEEN 1 AND 999),
  submitted timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(cycle,army)
);
CREATE TABLE war_freezes (cycle integer PRIMARY KEY REFERENCES eco_cycles, terrain jsonb NOT NULL, permissions jsonb NOT NULL);
CREATE TABLE war_reports (
  cycle integer REFERENCES eco_cycles, army text REFERENCES war_groups, house text NOT NULL REFERENCES houses,
  result jsonb NOT NULL, PRIMARY KEY(cycle,army)
);
CREATE INDEX war_report_house ON war_reports(house,cycle);
ALTER TABLE eco_projects DROP CONSTRAINT eco_projects_task_check;
ALTER TABLE eco_projects ADD CHECK(task IN ('réparer','entrepôt','légion','fortification'));
