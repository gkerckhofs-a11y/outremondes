ALTER TABLE frontier_colonies_v51 ADD COLUMN boarded_rations smallint NOT NULL DEFAULT 0 CHECK(boarded_rations BETWEEN 0 AND 3),
  ADD COLUMN unloaded boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT frontier_boarding_unload CHECK(NOT unloaded OR boarded_rations>0);
