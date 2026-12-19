CREATE TABLE imperial_honours (
 id uuid PRIMARY KEY,
 person uuid NOT NULL REFERENCES people,
 proposer uuid NOT NULL REFERENCES people,
 decoration integer NOT NULL CHECK(decoration BETWEEN 0 AND 14),
 evidence text NOT NULL,
 citation text NOT NULL,
 fact text NOT NULL,
 source_key text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewed','declined','signed')),
 reviewer uuid REFERENCES accounts,
 signer uuid REFERENCES accounts,
 sovereign uuid REFERENCES people,
 sovereign_name text,
 recipient_name text,
 signed_at timestamptz,
 grade integer,
 gain integer,
 slot integer CHECK(slot BETWEEN 1 AND 3),
 CHECK(person<>proposer),
 CHECK(slot IS NULL OR status='signed'),
 CHECK((status='signed' AND signed_at IS NOT NULL AND signer IS NOT NULL AND sovereign IS NOT NULL
   AND recipient_name IS NOT NULL AND sovereign_name IS NOT NULL AND reviewer IS NOT NULL AND grade IS NOT NULL AND gain IS NOT NULL
   AND CASE WHEN decoration IN (0,1,2,13) THEN grade=0 AND gain=0
     ELSE grade BETWEEN 1 AND 3 AND gain=CASE WHEN grade=2 THEN 2 ELSE 3 END END)
   OR (status<>'signed' AND signed_at IS NULL AND grade IS NULL AND gain IS NULL)),
 UNIQUE(person,decoration,grade),
 UNIQUE(person,slot)
);
CREATE UNIQUE INDEX honour_fact ON imperial_honours(person,fact) WHERE status<>'declined';
CREATE UNIQUE INDEX honour_source ON imperial_honours(person,source_key) WHERE status<>'declined';
CREATE UNIQUE INDEX honour_pending ON imperial_honours(person,decoration) WHERE status IN ('pending','reviewed');
CREATE UNIQUE INDEX honour_worn ON imperial_honours(person,decoration) WHERE slot IS NOT NULL;
