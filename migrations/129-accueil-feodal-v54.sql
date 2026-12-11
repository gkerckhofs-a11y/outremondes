-- V5.4: opt-in from the Régie; no changes to an existing campaign on migration alone.
CREATE TABLE launch_v54 (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 mode text NOT NULL DEFAULT 'legacy' CHECK(mode IN ('legacy','fondateurs','public')),
 changed_at timestamptz NOT NULL DEFAULT now(), changed_by uuid REFERENCES accounts
);
INSERT INTO launch_v54(singleton) VALUES(true);
ALTER TABLE invitations ADD COLUMN proposed_job text, ADD COLUMN proposed_mandate text;
ALTER TABLE seats ADD COLUMN proposed_mandate text, ADD COLUMN proposed_issuer uuid REFERENCES accounts;
CREATE TABLE house_honours_v54 (
 house text NOT NULL REFERENCES houses, person uuid NOT NULL REFERENCES people,
 label text NOT NULL CHECK(length(label) BETWEEN 1 AND 80),
 awarded_by uuid NOT NULL REFERENCES accounts, awarded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(house,person,label)
);
CREATE TABLE house_rank_history_v54 (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 house text NOT NULL REFERENCES houses, rank text NOT NULL CHECK(rank IN ('BARON','COMTE_ELECTEUR','DUC')),
 renegade boolean NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX house_rank_history_lookup_v54 ON house_rank_history_v54(house,id DESC);
-- A recognised direct vassal still counts towards the count's threshold if that
-- vassal itself becomes a count. Founding duchies are protected. No indirect
-- vassal or proposal is counted. A duke must be independent.
CREATE VIEW house_ranks_v54 AS
WITH homes AS (
 SELECT h.id,h.overlord,
   h.id IN ('aelys','varkhan','sereim','valdrenn','kryos','ordan') AND h.state='historique' AS founding
 FROM houses h WHERE h.state IN ('historique','reconnu')
), counts AS (
 SELECT h.id,h.overlord,h.founding,count(v.id)::int AS direct
 FROM homes h LEFT JOIN homes v ON v.overlord=h.id AND NOT v.founding
 GROUP BY h.id,h.overlord,h.founding
), qualified AS (
 SELECT h.*, (SELECT count(*)::int FROM counts v
  WHERE v.overlord=h.id AND NOT v.founding AND v.direct>=2) AS direct_counts
 FROM counts h
), ranked AS (
 SELECT *, CASE WHEN founding OR (overlord IS NULL AND direct_counts>=3) THEN 'DUC'
   WHEN direct>=2 THEN 'COMTE_ELECTEUR' ELSE 'BARON' END AS rank
 FROM qualified
)
SELECT id,overlord,founding,direct,direct_counts,rank,
 NOT founding AND overlord IS NULL AND rank<>'DUC' AS renegade
FROM ranked;
