INSERT INTO aura_action_policies(code,version,points,enabled) VALUES
  ('prime-victoire-mineure','V5.1-essai-1',2,false),
  ('prime-victoire-majeure','V5.1-essai-1',5,false),
  ('prime-defense','V5.1-essai-1',3,false),
  ('prime-conquete','V5.1-essai-1',8,false);

CREATE TABLE war_reward_plans_v51 (
  cycle integer NOT NULL,
  army text NOT NULL,
  order_revision integer NOT NULL,
  revision integer NOT NULL CHECK(revision>0),
  lord uuid NOT NULL REFERENCES people,
  officer uuid REFERENCES people,
  allocation text NOT NULL CHECK(allocation IN ('suzerain','commandement','partage')),
  objective text NOT NULL,
  rates jsonb NOT NULL,
  lord_signed boolean NOT NULL,
  officer_signed boolean NOT NULL,
  frozen boolean NOT NULL DEFAULT false,
  PRIMARY KEY(cycle,army),
  FOREIGN KEY(cycle,army) REFERENCES war_orders,
  CHECK(allocation='suzerain' OR officer IS NOT NULL)
);

CREATE TABLE war_reward_facts_v51 (
  id text PRIMARY KEY,
  cycle integer NOT NULL,
  army text NOT NULL,
  house text NOT NULL REFERENCES houses,
  theatre text NOT NULL CHECK(theatre IN ('terre','orbite')),
  site text,
  type text NOT NULL CHECK(type IN ('victoire','défense','conquête')),
  report jsonb NOT NULL,
  colony text REFERENCES frontier_colonies_v51,
  FOREIGN KEY(cycle,army) REFERENCES war_reports,
  FOREIGN KEY(cycle,army) REFERENCES war_reward_plans_v51,
  CHECK(type<>'conquête' OR (theatre='terre' AND site IS NOT NULL)),
  CHECK(colony IS NULL OR type='conquête')
);

CREATE TABLE war_reward_awards_v51 (
  fact text PRIMARY KEY REFERENCES war_reward_facts_v51,
  policy text NOT NULL,
  category text NOT NULL CHECK(category IN ('mineure','majeure','défense','conquête')),
  points integer NOT NULL CHECK(points>0),
  distribution jsonb NOT NULL,
  reason text NOT NULL CHECK(btrim(reason)<>''),
  registrar uuid NOT NULL REFERENCES accounts(id),
  awarded_at timestamptz NOT NULL DEFAULT now()
);
