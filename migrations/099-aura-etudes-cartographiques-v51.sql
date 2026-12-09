INSERT INTO aura_action_policies(code,version,points,enabled)
VALUES('etude-cartographique','V5.1-essai-1',3,false);

CREATE TABLE study_aura_funding_v51 (
  study uuid PRIMARY KEY REFERENCES pro_studies,
  reservation text NOT NULL UNIQUE REFERENCES aura_reservations(reference),
  policy text NOT NULL CHECK(btrim(policy)<>'')
);
