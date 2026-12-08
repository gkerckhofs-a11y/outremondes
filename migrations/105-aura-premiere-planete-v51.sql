INSERT INTO aura_action_policies(code,version,points,enabled)
VALUES('premiere-planete','V5.1-essai-1',3,false);

ALTER TABLE collective_discoveries_v51 ADD COLUMN reward_points integer CHECK(reward_points BETWEEN 1 AND 15),
  ADD COLUMN reward_policy text CHECK(btrim(reward_policy)<>''),
  ADD CHECK((reward_points IS NULL)=(reward_policy IS NULL)),
  ADD CHECK(reward_points IS NULL OR kind='monde');
