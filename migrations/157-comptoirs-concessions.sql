ALTER TABLE comptoir_concessions ADD COLUMN exclusive boolean NOT NULL DEFAULT false,
 ADD COLUMN harvest_percent integer NOT NULL DEFAULT 0 CHECK(harvest_percent BETWEEN 0 AND 99);
CREATE TABLE comptoir_concession_harvests (
 expedition uuid PRIMARY KEY REFERENCES individual_expeditions(id),
 concession uuid NOT NULL REFERENCES comptoir_concessions(id),
 item uuid NOT NULL REFERENCES possessions(id),
 share_item uuid REFERENCES possessions(id),
 beneficiary uuid NOT NULL REFERENCES people(id),
 gross integer NOT NULL CHECK(gross BETWEEN 1 AND 10),
 levy integer NOT NULL CHECK(levy>=0),
 net integer NOT NULL CHECK(net>0),
 created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
 CHECK(gross=levy+net),
 CHECK((levy>0)=(share_item IS NOT NULL))
);
CREATE TRIGGER comptoir_concession_harvest_history BEFORE UPDATE OR DELETE ON comptoir_concession_harvests
 FOR EACH ROW EXECUTE FUNCTION eco_immutable();
