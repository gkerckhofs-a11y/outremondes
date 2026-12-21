-- Civil eligibility is intentionally separate from recognised House membership.
ALTER TABLE people ADD COLUMN seeking_house boolean NOT NULL DEFAULT false;
CREATE VIEW independent_players AS
 SELECT p.* FROM people p JOIN accounts a ON a.id=p.account
 WHERE p.state='actif' AND p.active_at IS NOT NULL AND p.house IS NULL
 AND a.kind IN ('player','test') AND a.verified AND NOT a.suspended
 AND NOT EXISTS(SELECT 1 FROM seats s JOIN houses h ON h.id=s.house WHERE s.account=p.account
   AND (s.state<>'préparatoire' OR h.state NOT IN ('projet','correction','refusé','soumis')))
 AND EXISTS(SELECT 1 FROM launch_v54 WHERE mode<>'legacy');
CREATE VIEW civil_players AS
 SELECT * FROM pro_players
 UNION ALL
 SELECT id,account,house,profession,skills,sheet,published,
 coalesce(nullif(sheet->>'nom',''),'Personnage') FROM independent_players;
CREATE VIEW recruitment_profiles AS
 SELECT d.account,d.sheet FROM player_drafts d JOIN accounts a ON a.id=d.account
 WHERE d.seeking AND a.kind='player' AND a.verified AND NOT a.suspended
 AND NOT EXISTS(SELECT 1 FROM seats s WHERE s.account=a.id)
 AND NOT EXISTS(SELECT 1 FROM people p WHERE p.account=a.id)
 AND NOT EXISTS(SELECT 1 FROM casting_requests WHERE applicant=a.id AND state='attribué')
 AND NOT EXISTS(SELECT 1 FROM invitations WHERE email=a.email AND canonical_role IS NOT NULL AND used_by IS NULL AND NOT revoked AND expires>now())
 UNION ALL
 SELECT account,sheet FROM independent_players p WHERE seeking_house AND NOT EXISTS(SELECT FROM seats s WHERE s.account=p.account);
