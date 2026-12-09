ALTER TABLE oracle_verses
  DROP CONSTRAINT oracle_verses_lines_check,
  ADD CONSTRAINT oracle_verses_lines_check CHECK (jsonb_typeof(lines)='array' AND jsonb_array_length(lines) BETWEEN 1 AND 5),
  ADD COLUMN kind text NOT NULL DEFAULT 'simulation' CHECK (kind IN ('simulation','documentaire','citation'));
