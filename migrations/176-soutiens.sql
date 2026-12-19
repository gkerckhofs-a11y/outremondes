CREATE TABLE relief_support(
 request uuid REFERENCES relief_calls, house text REFERENCES houses,
 coordinator uuid NOT NULL REFERENCES people, escort boolean NOT NULL DEFAULT false,
 PRIMARY KEY(request,house)
);
CREATE TABLE relief_volunteers(
 request uuid REFERENCES relief_calls, doctor uuid REFERENCES people,
 PRIMARY KEY(request,doctor)
);
ALTER TABLE relief_deliveries ADD COLUMN sponsor text REFERENCES houses;
ALTER TABLE relief_deliveries ADD COLUMN refunded_at timestamptz;
CREATE TABLE relief_medals(
 cycle integer REFERENCES eco_cycles, person uuid REFERENCES people,
 request uuid NOT NULL REFERENCES relief_calls, issuer uuid NOT NULL REFERENCES accounts,
 PRIMARY KEY(cycle,person)
);
