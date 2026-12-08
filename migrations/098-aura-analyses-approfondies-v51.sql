INSERT INTO aura_action_policies(code,version,points,enabled)
VALUES('analyse-approfondie','V5.1-essai-1',3,false);

CREATE TABLE analysis_aura_funding_v51 (
  analysis uuid PRIMARY KEY REFERENCES pro_analyses,
  reservation text NOT NULL UNIQUE REFERENCES aura_reservations(reference),
  policy text NOT NULL CHECK(btrim(policy)<>'')
);
