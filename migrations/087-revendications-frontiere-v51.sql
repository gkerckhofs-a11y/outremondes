ALTER TABLE collective_claims_v51 ADD COLUMN world text REFERENCES fiefs(id);
UPDATE collective_claims_v51 c SET world=d.world
  FROM collective_discoveries_v51 d WHERE d.expedition=c.expedition;
ALTER TABLE collective_claims_v51 ALTER COLUMN world SET NOT NULL;
ALTER TABLE collective_claims_v51 ALTER COLUMN expedition DROP NOT NULL;
CREATE INDEX collective_claim_world_v51 ON collective_claims_v51(world,house,until_cycle);
