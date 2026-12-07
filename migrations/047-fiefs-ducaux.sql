-- Initial titles on existing campaigns. Keep any later political or military change.
UPDATE fiefs f
SET holder=d.house, ancestral=d.house, controller=coalesce(f.controller,d.house)
FROM (VALUES ('meros','valdrenn'),('veyr','varkhan'),('halys','sereim'),
             ('astrea','aelys'),('kareth','kryos'),('orvane','ordan')) d(world,house)
WHERE f.id=d.world AND (f.holder IS NULL OR f.holder=d.house) AND f.ancestral IS NULL
  AND NOT EXISTS (SELECT FROM fiefs other WHERE other.ancestral=d.house);
