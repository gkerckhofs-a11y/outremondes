INSERT INTO aura_action_policies(code,version,points,enabled)
VALUES('oeuvre-prestige','V5.1-essai-1',3,false);

CREATE TABLE art_aura_funding_v51 (
  piece uuid PRIMARY KEY REFERENCES pro_art,
  reservation text NOT NULL UNIQUE REFERENCES aura_reservations(reference),
  policy text NOT NULL CHECK(btrim(policy)<>'')
);
