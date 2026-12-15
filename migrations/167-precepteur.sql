-- Repères privés du lecteur. Aucun effet sur les acquis ou les récompenses.
CREATE TABLE player_guide_marks (
  account uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  person uuid NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  mark text NOT NULL CHECK (length(mark) BETWEEN 1 AND 64),
  PRIMARY KEY (account,person,mark)
);
