-- Extend the existing registry; no parallel workflow or new official powers.
ALTER TABLE house_board DROP CONSTRAINT house_board_kind_check;
ALTER TABLE house_board ADD CONSTRAINT house_board_kind_check
 CHECK(kind IN ('mission','objectif','chronique','proposition','contribution'));
ALTER TABLE house_board DROP CONSTRAINT house_board_check;
ALTER TABLE house_board ADD CONSTRAINT house_board_assigned_check
 CHECK ((kind='mission' AND assigned IS NOT NULL) OR kind='proposition' OR (kind NOT IN ('mission','proposition') AND assigned IS NULL));
ALTER TABLE house_board ADD COLUMN domain text;
ALTER TABLE house_board ADD COLUMN parent uuid;
ALTER TABLE house_board ADD CONSTRAINT house_board_domain_check CHECK (
 (kind='proposition' AND domain IS NOT NULL AND domain IN ('general','recruter','héraut','conseiller','hommage','intendance'))
 OR (kind<>'proposition' AND domain IS NULL));
ALTER TABLE house_board ADD CONSTRAINT house_board_parent_check CHECK ((kind='contribution')=(parent IS NOT NULL));
ALTER TABLE house_board ADD CONSTRAINT house_board_contribution_check CHECK (kind<>'contribution' OR outcome IS NULL);
ALTER TABLE house_board ADD CONSTRAINT house_board_house_id_unique UNIQUE(house,id);
ALTER TABLE house_board ADD CONSTRAINT house_board_parent_fk FOREIGN KEY(house,parent) REFERENCES house_board(house,id);
CREATE INDEX house_board_parent_idx ON house_board(house,parent) WHERE parent IS NOT NULL;
