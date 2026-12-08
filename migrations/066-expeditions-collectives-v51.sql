-- V5.1 closed recipe: durable crew and consent, without launch or rewards.
CREATE TABLE collective_expeditions_v51 (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  leader uuid NOT NULL REFERENCES people(id),
  cycle integer NOT NULL REFERENCES eco_cycles(number),
  title text NOT NULL CHECK(length(btrim(title)) BETWEEN 3 AND 160),
  scenario text NOT NULL CHECK(length(btrim(scenario)) BETWEEN 1 AND 160),
  state text NOT NULL DEFAULT 'préparation' CHECK(state IN ('préparation','annulée','en route','retour','close')),
  revision integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE collective_crew_v51 (
  expedition uuid NOT NULL REFERENCES collective_expeditions_v51(id),
  person uuid NOT NULL REFERENCES people(id),
  role text NOT NULL CHECK(length(btrim(role)) BETWEEN 2 AND 80),
  consent text NOT NULL DEFAULT 'invité' CHECK(consent IN ('invité','accepté','refusé','retiré')),
  decided_at timestamptz,
  PRIMARY KEY(expedition,person)
);
CREATE INDEX collective_crew_person_v51 ON collective_crew_v51(person,consent);
