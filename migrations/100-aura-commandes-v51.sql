INSERT INTO aura_action_policies(code,version,points,enabled)
VALUES('commande-cycle','V5.1-essai-1',3,false);

CREATE TABLE contract_aura_funding_v51 (
  contract uuid PRIMARY KEY REFERENCES pro_contracts,
  reservation text NOT NULL UNIQUE REFERENCES aura_reservations(reference),
  policy text NOT NULL CHECK(btrim(policy)<>'')
);
