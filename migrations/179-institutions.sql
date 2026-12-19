CREATE TABLE institution_admins (
 institution text PRIMARY KEY,
 person uuid REFERENCES people(id),
 revision int NOT NULL DEFAULT 0
);
CREATE TABLE institution_members (
 institution text NOT NULL REFERENCES institution_admins(institution),
 person uuid NOT NULL REFERENCES people(id),
 joined_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(institution,person)
);
