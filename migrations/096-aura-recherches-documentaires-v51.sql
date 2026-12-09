INSERT INTO aura_action_policies(code,version,points,enabled) VALUES
  ('recherche-vestige','V5.1-essai-1',3,false),
  ('recherche-liaison','V5.1-essai-1',3,false);

CREATE TABLE research_aura_funding_v51 (
  research uuid PRIMARY KEY REFERENCES pro_research,
  reservation text NOT NULL UNIQUE REFERENCES aura_reservations(reference),
  policy text NOT NULL CHECK(btrim(policy)<>'')
);
