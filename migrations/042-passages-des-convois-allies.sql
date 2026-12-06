CREATE TABLE assistance_routes (
  pact uuid PRIMARY KEY REFERENCES house_assistance, origin_system text NOT NULL, destination_system text NOT NULL,
  CHECK(origin_system<>destination_system)
);
CREATE TABLE assistance_passages (
  pact uuid REFERENCES assistance_routes, cycle integer REFERENCES eco_cycles, leg text NOT NULL CHECK(leg IN ('aller','retour')),
  depot text NOT NULL REFERENCES fiefs, registrar uuid NOT NULL REFERENCES accounts,
  state text NOT NULL CHECK(state IN ('réservé','effectué','libéré')),
  PRIMARY KEY(pact,cycle,leg)
);
