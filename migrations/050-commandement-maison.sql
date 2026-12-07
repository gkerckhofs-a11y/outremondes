ALTER TABLE war_groups ADD COLUMN description text NOT NULL DEFAULT '' CHECK (length(description)<=600);

CREATE TABLE war_order_drafts (
 cycle integer REFERENCES eco_cycles,
 army text REFERENCES war_groups,
 author uuid REFERENCES accounts,
 instructions jsonb NOT NULL,
 priority integer NOT NULL CHECK(priority BETWEEN 1 AND 999),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(cycle,army,author)
);
