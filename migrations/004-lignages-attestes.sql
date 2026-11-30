ALTER TABLE family ALTER COLUMN proposed_by DROP NOT NULL;
ALTER TABLE family ADD COLUMN source text NOT NULL DEFAULT '';
ALTER TABLE family ADD CONSTRAINT provenance_lignage CHECK (proposed_by IS NOT NULL OR (state='reconnu' AND source<>''));
