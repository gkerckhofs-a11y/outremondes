-- Offline template, never run automatically. Bind the private JSON and insert
-- the identical read-only control query at the marker (see docs/marches.md).
DO $cutover$
DECLARE
  manifest text := '__PRIVATE_PLAN__';
  input jsonb := manifest::jsonb;
  problems text;
  affected integer;
BEGIN
  IF encode(sha256(convert_to(manifest,'UTF8')),'hex') <> '148613d36521c870456f908c0634cc1632695ab3cbfb2dcc5c14c4842b5629d2'
    THEN RAISE EXCEPTION 'Plan non validé'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('outremondes:campaign:write'));
  LOCK TABLE fiefs, welcome_worlds, marches_systems, marches_links, marches_places IN SHARE ROW EXCLUSIVE MODE;
  IF EXISTS(SELECT FROM marches_systems) THEN RAISE EXCEPTION 'Carte déjà installée'; END IF;
  SELECT string_agg(domaine,', ') INTO problems FROM (
    __CONTROL_SQL__
  ) conflicts;
  IF problems IS NOT NULL THEN RAISE EXCEPTION 'Conflits de campagne : %', problems; END IF;
  INSERT INTO marches_systems SELECT * FROM jsonb_to_recordset(input->'nodes') AS t(name text,x real,y real);
  INSERT INTO marches_links(a,b,opened_at)
    SELECT a,b,CASE WHEN active THEN now() END FROM jsonb_to_recordset(input->'edges') AS e(a text,b text,active boolean);
  INSERT INTO marches_places(world,origin,system_name,x,y,initial,previous_route)
    SELECT p.id,p.origin,p.s,p.x,p.y,p.kind<>'secret',w.record->>'route'
    FROM jsonb_to_recordset(input->'points') AS p(id text,origin text,s text,x real,y real,kind text)
    LEFT JOIN welcome_worlds w ON w.fief=p.id;
  UPDATE fiefs f SET system_name=p.system_name FROM marches_places p
    WHERE p.world=f.id AND f.system_name=p.origin AND p.origin<>p.system_name;
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected<>80 THEN RAISE EXCEPTION 'Rattachements incomplets'; END IF;
  UPDATE welcome_worlds w SET record=w.record || jsonb_build_object('system',p.system_name,
    'route','Accès local depuis la Porte du Ciel du système de '||p.system_name||'.')
    FROM marches_places p WHERE p.world=w.fief AND p.origin<>p.system_name;
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected<>80 OR (SELECT count(*) FROM marches_public_systems)<>12
    OR (SELECT count(*) FROM marches_links WHERE opened_at IS NOT NULL)<>19
    OR (SELECT count(*) FROM marches_places WHERE initial)<>73
    OR EXISTS (SELECT FROM marches_links l WHERE opened_at IS NOT NULL AND
       (a NOT IN (SELECT name FROM marches_public_systems) OR b NOT IN (SELECT name FROM marches_public_systems)))
    THEN RAISE EXCEPTION 'Réseau incohérent'; END IF;
END $cutover$;
