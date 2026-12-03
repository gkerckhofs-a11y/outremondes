CREATE TABLE library_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bytes bytea NOT NULL
);
CREATE TABLE edition_images (
  work uuid NOT NULL, version integer NOT NULL,
  position integer NOT NULL CHECK (position > 0),
  image uuid NOT NULL REFERENCES library_images,
  after_paragraph integer CHECK (after_paragraph > 0),
  caption text NOT NULL, credit text NOT NULL, alt text NOT NULL,
  PRIMARY KEY (work,version,position),
  FOREIGN KEY (work,version) REFERENCES editions(work,version) ON DELETE CASCADE
);
