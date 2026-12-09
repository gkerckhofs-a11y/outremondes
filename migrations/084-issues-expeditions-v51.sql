CREATE TABLE collective_scene_choices_v51 (
  expedition uuid NOT NULL REFERENCES collective_missions_v51(expedition),
  phase integer NOT NULL CHECK(phase BETWEEN 1 AND 3),
  option text NOT NULL CHECK(option IN ('a','b')),
  label text NOT NULL CHECK(length(btrim(label)) BETWEEN 1 AND 180),
  result text NOT NULL CHECK(length(btrim(result)) BETWEEN 1 AND 1200),
  PRIMARY KEY(expedition,phase,option)
);
ALTER TABLE collective_log_v51 ADD COLUMN choice_label text;
