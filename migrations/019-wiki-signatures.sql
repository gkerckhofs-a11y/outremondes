ALTER TABLE editions
  ADD COLUMN wiki_revision integer NOT NULL DEFAULT 0,
  ADD COLUMN wiki_author_name text;

CREATE TABLE edition_coauthors (
  work uuid NOT NULL,
  version integer NOT NULL,
  account uuid NOT NULL REFERENCES accounts,
  accepted_at timestamptz,
  signer_name text,
  PRIMARY KEY (work,version,account),
  FOREIGN KEY (work,version) REFERENCES editions(work,version) ON DELETE CASCADE,
  CHECK ((accepted_at IS NULL) = (signer_name IS NULL))
);
CREATE INDEX edition_coauthors_account ON edition_coauthors(account,work,version);

CREATE TABLE edition_illustrators (
  work uuid NOT NULL,
  version integer NOT NULL,
  account uuid NOT NULL REFERENCES accounts,
  PRIMARY KEY (work,version,account),
  FOREIGN KEY (work,version) REFERENCES editions(work,version) ON DELETE CASCADE
);
CREATE INDEX edition_illustrators_account ON edition_illustrators(account,work,version);

ALTER TABLE edition_images
  ADD COLUMN illustrator uuid REFERENCES accounts,
  ADD COLUMN illustrator_name text,
  ADD CHECK ((illustrator IS NULL) = (illustrator_name IS NULL));
