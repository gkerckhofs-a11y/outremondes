ALTER TABLE oracle_verses
  DROP CONSTRAINT oracle_verses_kind_check,
  ADD CONSTRAINT oracle_verses_kind_check CHECK (kind IN ('simulation','documentaire','citation','verset','méditation'));

CREATE TABLE oracle_book_sections (
  slug text NOT NULL,
  version int NOT NULL,
  heading text NOT NULL CHECK (char_length(heading) BETWEEN 1 AND 300),
  fingerprint text NOT NULL CHECK (fingerprint ~ '^[0-9a-f]{64}$'),
  PRIMARY KEY (slug,version,heading),
  FOREIGN KEY (slug,version) REFERENCES canon_editions(slug,version) ON DELETE CASCADE
);
