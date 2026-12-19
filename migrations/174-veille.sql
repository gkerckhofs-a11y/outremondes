CREATE TABLE college_watch(cycle integer PRIMARY KEY REFERENCES eco_cycles, registrar uuid NOT NULL REFERENCES accounts,enabled boolean NOT NULL);
CREATE TABLE college_visits(
 cycle integer REFERENCES eco_cycles,person uuid REFERENCES people,world text REFERENCES fiefs,
 incident uuid UNIQUE REFERENCES health_cases, protection_until timestamptz, PRIMARY KEY(cycle,person,world));
CREATE TABLE college_orders(
 id uuid PRIMARY KEY, cycle integer NOT NULL REFERENCES eco_cycles,
 world text REFERENCES fiefs, fleet text REFERENCES war_groups,
 scope text NOT NULL CHECK(scope IN ('contrôle','partielle','totale','orbite')),
 reason text NOT NULL, issued timestamptz NOT NULL DEFAULT now(), expires timestamptz NOT NULL,
 issuer uuid NOT NULL REFERENCES accounts, released timestamptz,
 CHECK((world IS NOT NULL AND fleet IS NULL AND scope<>'orbite') OR (fleet IS NOT NULL AND world IS NULL AND scope='orbite')),
 CHECK(expires>issued AND expires<=issued+interval '48 hours'));
CREATE TABLE college_passes(ord uuid REFERENCES college_orders, person uuid REFERENCES people, issuer uuid NOT NULL REFERENCES accounts,PRIMARY KEY(ord,person));
