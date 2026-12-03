CREATE TABLE pilot_sessions (
 id uuid PRIMARY KEY, first_cycle integer NOT NULL UNIQUE CHECK(first_cycle>0),
 opened_by uuid NOT NULL REFERENCES accounts, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE pilot_houses (
 pilot uuid REFERENCES pilot_sessions, house text REFERENCES houses, PRIMARY KEY(pilot,house)
);
CREATE TABLE pilot_readings (
 pilot uuid NOT NULL, house text NOT NULL, cycle integer NOT NULL REFERENCES eco_cycles,
 phase text NOT NULL CHECK(phase IN ('ouverture','clôture')), schema_version int NOT NULL DEFAULT 1,
 published_at timestamptz NOT NULL DEFAULT now(), report_hash text NOT NULL, house_name text NOT NULL,
 mode text CHECK(mode IN ('Conservation','Expansion')), titled int NOT NULL, held_titles int NOT NULL,
 ancestral_control boolean, members int NOT NULL, contracts int NOT NULL, slots int NOT NULL,
 research_done int NOT NULL, artwork int NOT NULL, sales int NOT NULL, deliveries int NOT NULL,
 units int NOT NULL, unpaid_units int NOT NULL, treasury bigint NOT NULL,
 PRIMARY KEY(pilot,cycle,phase,house), FOREIGN KEY(pilot,house) REFERENCES pilot_houses
);
CREATE TABLE pilot_reviews (
 id uuid PRIMARY KEY, pilot uuid NOT NULL REFERENCES pilot_sessions, cycle int NOT NULL REFERENCES eco_cycles,
 revision int NOT NULL CHECK(revision>0), author uuid NOT NULL REFERENCES accounts, created_at timestamptz NOT NULL DEFAULT now(),
 minutes int CHECK(minutes>=0), participants int CHECK(participants>=0), notes text NOT NULL DEFAULT '',
 decision text NOT NULL CHECK(decision IN ('à observer','poursuivre','corriger','suspendre')),
 UNIQUE(pilot,cycle,revision)
);
