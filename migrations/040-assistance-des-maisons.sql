ALTER TABLE individual_module_settings DROP CONSTRAINT individual_module_settings_module_check,
  ADD CHECK(module IN ('distribution','pa','lettres','possessions','voyages','exploration','fiscalité','cohortes','renseignement','gloire','orbite','ateliers','santé','corsaires','assistance'));
ALTER TABLE individual_cycle_modules DROP CONSTRAINT individual_cycle_modules_module_check,
  ADD CHECK(module IN ('distribution','pa','lettres','possessions','voyages','exploration','fiscalité','cohortes','renseignement','gloire','orbite','ateliers','santé','corsaires','assistance'));
CREATE TABLE house_assistance (
  id uuid PRIMARY KEY, cycle integer NOT NULL REFERENCES eco_cycles, giver text NOT NULL REFERENCES houses, receiver text NOT NULL REFERENCES houses,
  kind text NOT NULL CHECK(kind IN ('don-crédits','prêt-crédits','don-matières','prêt-matières','appui','prêt-groupe','cession')),
  units integer NOT NULL CHECK(units>=0), asset text NOT NULL CHECK(asset IN ('C','A','V','N')), army text REFERENCES war_groups,
  origin text REFERENCES fiefs, destination text REFERENCES fiefs, due integer NOT NULL, terms text NOT NULL, signer uuid NOT NULL REFERENCES accounts,
  countersigner uuid REFERENCES accounts, state text NOT NULL DEFAULT 'offert' CHECK(state IN ('offert','refusé','retiré','signé','livré','exécuté','échu')),
  remainder integer NOT NULL DEFAULT 0 CHECK(remainder>=0), CHECK(giver<>receiver AND due>=cycle)
);
CREATE UNIQUE INDEX one_group_loan ON house_assistance(army) WHERE state='signé' AND kind='prêt-groupe';
