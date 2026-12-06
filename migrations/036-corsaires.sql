ALTER TABLE individual_module_settings DROP CONSTRAINT individual_module_settings_module_check,
  ADD CHECK(module IN ('distribution','pa','lettres','possessions','voyages','exploration','fiscalité','cohortes','renseignement','gloire','orbite','ateliers','santé','corsaires'));
ALTER TABLE individual_cycle_modules DROP CONSTRAINT individual_cycle_modules_module_check,
  ADD CHECK(module IN ('distribution','pa','lettres','possessions','voyages','exploration','fiscalité','cohortes','renseignement','gloire','orbite','ateliers','santé','corsaires'));
CREATE TABLE corsair_companies (
  id uuid PRIMARY KEY, name text NOT NULL, zone text NOT NULL, chance int NOT NULL CHECK(chance BETWEEN 0 AND 100),
  capacity int NOT NULL CHECK(capacity BETWEEN 1 AND 20), price int NOT NULL CHECK(price BETWEEN 1 AND 20),
  ransom int NOT NULL CHECK(ransom BETWEEN 0 AND 20), hours int NOT NULL CHECK(hours BETWEEN 1 AND 48),
  registrar uuid NOT NULL REFERENCES accounts
);
CREATE TABLE corsair_commissions (
  id uuid PRIMARY KEY, cycle int NOT NULL REFERENCES eco_cycles, company uuid NOT NULL REFERENCES corsair_companies,
  sponsor text REFERENCES houses, rival text REFERENCES houses, signer uuid NOT NULL REFERENCES accounts, seed uuid NOT NULL DEFAULT gen_random_uuid(),
  CHECK(sponsor<>rival), UNIQUE(cycle,company,sponsor,rival)
);
CREATE TABLE corsair_draws (
  journey uuid PRIMARY KEY REFERENCES civil_journeys, commission uuid NOT NULL REFERENCES corsair_commissions,
  person uuid NOT NULL REFERENCES people, cycle int NOT NULL REFERENCES eco_cycles, roll int NOT NULL CHECK(roll BETWEEN 0 AND 99)
);
CREATE TABLE corsair_incidents (
  journey uuid PRIMARY KEY REFERENCES corsair_draws, cycle int NOT NULL REFERENCES eco_cycles, person uuid NOT NULL REFERENCES people,
  house text NOT NULL REFERENCES houses, until_at timestamptz NOT NULL,
  state text NOT NULL CHECK(state IN ('incident','captif','libéré')), outcome text, demand int NOT NULL CHECK(demand>=0),
  offer int CHECK(offer>=0), revision int NOT NULL DEFAULT 1, UNIQUE(cycle,person)
);
CREATE TABLE corsair_pledges (
  id uuid PRIMARY KEY, journey uuid NOT NULL REFERENCES corsair_incidents, actor uuid NOT NULL REFERENCES accounts,
  payer text NOT NULL, units int NOT NULL CHECK(units>0), state text NOT NULL DEFAULT 'réservé' CHECK(state IN ('réservé','rendu','payé'))
);
