-- Les fiches historiques GARDE ne changent ni de métier ni de compétences.
CREATE TABLE military_oaths (
 id uuid PRIMARY KEY,
 person uuid NOT NULL REFERENCES people,
 house text NOT NULL REFERENCES houses,
 issuer uuid NOT NULL REFERENCES people,
 imperial boolean NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 accepted_at timestamptz,
 ended_at timestamptz,
 CHECK (person<>issuer)
);
CREATE UNIQUE INDEX one_live_oath ON military_oaths(person,house,imperial) WHERE ended_at IS NULL;

CREATE TABLE military_duties (
 id uuid PRIMARY KEY,
 person uuid NOT NULL REFERENCES people,
 house text NOT NULL REFERENCES houses,
 cycle integer NOT NULL REFERENCES eco_cycles,
 army text NOT NULL REFERENCES war_groups,
 duty text NOT NULL,
 approved_by uuid REFERENCES people,
 evidence text UNIQUE REFERENCES pro_evidence,
 UNIQUE(person,cycle),
 CHECK (approved_by IS NULL OR approved_by<>person)
);
CREATE TABLE military_readiness (
 cycle integer REFERENCES eco_cycles,
 army text REFERENCES war_groups,
 PRIMARY KEY(cycle,army)
);

-- Seules les pièces déjà reconnues par un témoin indépendant comptent.
CREATE VIEW military_roster AS
SELECT p.id,p.account,p.house,p.name,p.skills,p.profession,
  (SELECT count(*)::int FROM pro_evidence e WHERE e.person=p.id AND e.state='reconnue'
    AND e.skill IN ('COMBAT_CONVENTIONNEL','PROTECTION')) AS services,
  p.profession='GARDE' OR EXISTS(SELECT FROM military_oaths o WHERE o.person=p.id AND o.house=p.house
    AND NOT o.imperial AND o.accepted_at IS NOT NULL AND o.ended_at IS NULL) AS guard
FROM pro_players p JOIN accounts a ON a.id=p.account
WHERE p.profession IN ('LEGIONNAIRE','GARDE') AND a.kind<>'npc'
  AND NOT EXISTS(SELECT FROM aura_death_recognitions d WHERE d.person=p.id);

ALTER TABLE pro_missions ADD COLUMN corps text CHECK (corps IN ('legion','garde'));
