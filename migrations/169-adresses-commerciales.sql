-- Une ligne seulement après décision de la Régie. Les enseignes personnelles
-- conservent leur adresse dans comptoir_shops.world.
CREATE TABLE comptoir_addresses (
  shop text PRIMARY KEY,
  world text NOT NULL REFERENCES fiefs(id),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0)
);
ALTER TABLE comptoir_shops ADD COLUMN specialty text DEFAULT '' CHECK(length(specialty)<=100);
