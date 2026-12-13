CREATE TABLE secrets_note_offers (
 id uuid PRIMARY KEY, source_note uuid NOT NULL REFERENCES secrets_notes(id),
 sender uuid NOT NULL REFERENCES people(id), recipient uuid NOT NULL REFERENCES people(id),
 title text NOT NULL, body text NOT NULL, pitch text NOT NULL DEFAULT '',
 price integer NOT NULL CHECK(price BETWEEN 0 AND 1000000),
 state text NOT NULL DEFAULT 'offered' CHECK(state IN ('offered','accepted','refused','cancelled','expired')),
 delivered uuid UNIQUE REFERENCES secrets_notes(id), expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK(sender<>recipient), CHECK((state='accepted')=(delivered IS NOT NULL))
);
CREATE TABLE secrets_circles (
 id uuid PRIMARY KEY, founder uuid NOT NULL REFERENCES people(id), name text NOT NULL,
 description text NOT NULL DEFAULT '', state text NOT NULL DEFAULT 'active' CHECK(state IN ('active','archived')),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(), CHECK(btrim(name)<>'')
);
CREATE TABLE secrets_circle_members (
 circle uuid NOT NULL REFERENCES secrets_circles(id), person uuid NOT NULL REFERENCES people(id),
 invited_by uuid NOT NULL REFERENCES people(id), state text NOT NULL CHECK(state IN ('invited','accepted','refused','left','removed')),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(), decided_at timestamptz,
 PRIMARY KEY(circle,person)
);
CREATE TABLE secrets_circle_documents (
 id uuid PRIMARY KEY, circle uuid NOT NULL REFERENCES secrets_circles(id), author uuid NOT NULL REFERENCES people(id),
 source_note uuid NOT NULL REFERENCES secrets_notes(id), title text NOT NULL, body text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(), UNIQUE(circle,source_note)
);
CREATE TRIGGER secrets_circle_document_history BEFORE UPDATE OR DELETE ON secrets_circle_documents
 FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TABLE secrets_gazette (
 id uuid PRIMARY KEY, author uuid NOT NULL REFERENCES people(id), title text NOT NULL, body text NOT NULL,
 withdrawn boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE secrets_alternative_grants (
 id uuid PRIMARY KEY REFERENCES secrets_notes(id), clue uuid NOT NULL, version integer NOT NULL,
 registrar uuid NOT NULL REFERENCES accounts(id), person uuid NOT NULL REFERENCES people(id),
 kind text NOT NULL CHECK(kind IN ('secours','expertise')), reason text NOT NULL CHECK(btrim(reason)<>''),
 FOREIGN KEY(clue,version) REFERENCES secrets_index_versions(clue,version)
);
CREATE TRIGGER secrets_alternative_history BEFORE UPDATE OR DELETE ON secrets_alternative_grants
 FOR EACH ROW EXECUTE FUNCTION eco_immutable();
ALTER TABLE secrets_arrivals ADD COLUMN scheduled_by uuid REFERENCES accounts(id);
ALTER TABLE secrets_arrivals ADD CONSTRAINT secrets_schedule_authorized CHECK(scheduled_by IS NULL OR scheduled_at IS NOT NULL);
