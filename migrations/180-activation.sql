CREATE TABLE activation_due (account uuid PRIMARY KEY REFERENCES seats(account) ON DELETE CASCADE);
INSERT INTO activation_due(account) SELECT s.account FROM seats s WHERE s.state='préparatoire'
  AND EXISTS (SELECT FROM applications x WHERE x.house=s.house AND x.account=s.account AND x.state='acceptée');
