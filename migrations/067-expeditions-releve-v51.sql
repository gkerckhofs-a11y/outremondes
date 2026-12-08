ALTER TABLE collective_expeditions_v51 ADD COLUMN proposed_leader uuid REFERENCES people(id);
