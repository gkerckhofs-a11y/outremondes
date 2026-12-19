CREATE TABLE house_board (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 house text NOT NULL REFERENCES houses,
 author uuid NOT NULL REFERENCES people,
 kind text NOT NULL CHECK(kind IN ('mission','objectif','chronique')),
 content text NOT NULL CHECK(length(btrim(content)) BETWEEN 1 AND 1200),
 assigned uuid REFERENCES people,
 cycle integer REFERENCES eco_cycles,
 created_at timestamptz NOT NULL DEFAULT now(),
 outcome text CHECK(outcome IN ('accompli','annulé')),
 closed_at timestamptz,
 closed_by uuid REFERENCES people,
 CHECK ((kind='mission')=(assigned IS NOT NULL)),
 CHECK (kind<>'objectif' OR cycle IS NOT NULL),
 CHECK ((outcome IS NULL)=(closed_at IS NULL) AND (outcome IS NULL)=(closed_by IS NULL))
);
CREATE INDEX house_board_home ON house_board(house,created_at DESC);
