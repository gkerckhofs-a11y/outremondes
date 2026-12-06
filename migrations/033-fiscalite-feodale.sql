-- No rights, taxes or flags are granted by the migration.
ALTER TABLE individual_module_settings DROP CONSTRAINT individual_module_settings_module_check,
  ADD CHECK(module IN ('distribution','pa','lettres','possessions','voyages','exploration','fiscalité','cohortes','renseignement','gloire'));
ALTER TABLE individual_cycle_modules DROP CONSTRAINT individual_cycle_modules_module_check,
  ADD CHECK(module IN ('distribution','pa','lettres','possessions','voyages','exploration','fiscalité','cohortes','renseignement','gloire'));

CREATE TABLE fiscal_rights (
  vassal text REFERENCES houses, homage integer NOT NULL, liege text NOT NULL REFERENCES houses,
  ceiling integer NOT NULL CHECK(ceiling BETWEEN 0 AND 1), basis text NOT NULL CHECK(btrim(basis)<>''),
  registrar uuid NOT NULL REFERENCES accounts, registered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(vassal,homage), FOREIGN KEY(vassal,homage) REFERENCES homages(house,version), CHECK(vassal<>liege)
);
CREATE VIEW fiscal_current_rights AS SELECT r.* FROM fiscal_rights r
  JOIN houses h ON h.id=r.vassal AND h.overlord=r.liege AND h.state IN ('historique','reconnu')
  JOIN houses l ON l.id=r.liege AND l.state IN ('historique','reconnu')
  JOIN homages o ON o.house=r.vassal AND o.version=r.homage AND o.overlord=r.liege AND o.decision='accepté'
  WHERE NOT EXISTS(SELECT FROM homages next WHERE next.house=r.vassal AND next.version>r.homage);
CREATE TABLE fiscal_policies (
  vassal text, homage integer, revision integer CHECK(revision>0), first_cycle integer NOT NULL CHECK(first_cycle>0),
  last_cycle integer CHECK(last_cycle>=first_cycle), rate integer NOT NULL CHECK(rate BETWEEN 0 AND 1),
  exempt_until integer CHECK(exempt_until>=first_cycle), reason text NOT NULL CHECK(btrim(reason)<>''),
  signer uuid NOT NULL REFERENCES accounts, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(vassal,homage,revision), FOREIGN KEY(vassal,homage) REFERENCES fiscal_rights
);
CREATE TABLE fiscal_assessments (
  cycle integer REFERENCES eco_cycles, fief text REFERENCES fiefs, vassal text NOT NULL, homage integer NOT NULL,
  revision integer NOT NULL, liege text NOT NULL REFERENCES houses, gross integer NOT NULL, admin integer NOT NULL,
  imperial integer NOT NULL CHECK(imperial>=0), net integer NOT NULL CHECK(net=greatest(0,gross-admin-imperial)),
  levy integer NOT NULL CHECK(levy BETWEEN 0 AND least(1,net)), operation text UNIQUE NOT NULL REFERENCES eco_operations,
  PRIMARY KEY(cycle,fief), FOREIGN KEY(vassal,homage,revision) REFERENCES fiscal_policies
);
CREATE TABLE war_upkeep_choices (
  cycle integer REFERENCES eco_cycles, unit text REFERENCES war_units, priority integer NOT NULL CHECK(priority BETWEEN 1 AND 999),
  release boolean NOT NULL, signer uuid NOT NULL REFERENCES accounts, version integer NOT NULL CHECK(version>0), PRIMARY KEY(cycle,unit)
);
ALTER TABLE war_groups ADD COLUMN display_name text CHECK(length(display_name) BETWEEN 1 AND 80);
ALTER TABLE eco_projects ADD COLUMN recruit_slot smallint CHECK(recruit_slot IS NULL OR (recruit_slot BETWEEN 1 AND 2 AND task='légion'));
DROP INDEX eco_project_slot;
CREATE UNIQUE INDEX eco_project_slot ON eco_projects(cycle,fief) WHERE recruit_slot IS NULL AND state IN ('préparé','exécuté');
CREATE UNIQUE INDEX war_recruit_slot ON eco_projects(cycle,fief,recruit_slot) WHERE recruit_slot IS NOT NULL AND state IN ('préparé','exécuté');
CREATE TRIGGER fiscal_history BEFORE UPDATE OR DELETE ON fiscal_assessments FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TRIGGER fiscal_policy_history BEFORE UPDATE OR DELETE ON fiscal_policies FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TRIGGER fiscal_right_history BEFORE UPDATE OR DELETE ON fiscal_rights FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TABLE war_intelligence (
  id uuid PRIMARY KEY, cycle integer NOT NULL REFERENCES eco_cycles, agent uuid NOT NULL REFERENCES people,
  army text NOT NULL REFERENCES war_groups, task text NOT NULL CHECK(task IN ('observer','protéger')),
  strength smallint CHECK(strength BETWEEN 1 AND 3), created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  UNIQUE(cycle,agent), CHECK(task<>'protéger' OR strength IS NULL)
);
CREATE TABLE war_command_roll (
  cycle integer REFERENCES eco_cycles, army text REFERENCES war_groups, person uuid REFERENCES people,
  house text NOT NULL REFERENCES houses, PRIMARY KEY(cycle,army)
);
CREATE TABLE war_glory (
  cycle integer, army text, result text NOT NULL, points smallint NOT NULL CHECK(points BETWEEN -1 AND 2),
  PRIMARY KEY(cycle,army), FOREIGN KEY(cycle,army) REFERENCES war_command_roll
);
ALTER TABLE war_intelligence ADD COLUMN location text NOT NULL REFERENCES fiefs;
