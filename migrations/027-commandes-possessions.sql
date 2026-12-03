CREATE TABLE pro_contract_deliveries (
  contract uuid PRIMARY KEY REFERENCES pro_contracts(id),
  hold uuid NOT NULL UNIQUE,
  item uuid NOT NULL REFERENCES possessions(id),
  quantity int NOT NULL CHECK(quantity BETWEEN 1 AND 1000000),
  title text NOT NULL CHECK(btrim(title) <> ''),
  received_item uuid REFERENCES possessions(id),
  FOREIGN KEY(hold,item) REFERENCES possession_reservations(ref,item)
);
