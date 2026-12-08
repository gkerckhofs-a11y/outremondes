INSERT INTO aura_action_policies(code,version,points,enabled)
VALUES('parution-complainte','V5.1-essai-1',2,false);

CREATE TABLE edition_aura_funding_v51 (
  work uuid NOT NULL,
  version integer NOT NULL,
  reservation text NOT NULL UNIQUE REFERENCES aura_reservations(reference),
  policy text NOT NULL CHECK(btrim(policy)<>''),
  PRIMARY KEY(work,version),
  FOREIGN KEY(work,version) REFERENCES editions(work,version)
);
