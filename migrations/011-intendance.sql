-- The test economy shares the existing campaign, titles and foundation records.
CREATE TABLE eco_cycles (
  number integer PRIMARY KEY CHECK(number>0),
  starts timestamptz NOT NULL DEFAULT now(),
  ends timestamptz NOT NULL DEFAULT (now()+interval '14 days'),
  state text NOT NULL CHECK(state IN ('ouvert','gelé','publié')),
  result text, CHECK(ends>starts)
);
CREATE UNIQUE INDEX eco_current ON eco_cycles((true)) WHERE state<>'publié';
CREATE TABLE eco_modes (
  cycle integer REFERENCES eco_cycles, house text REFERENCES houses, mode text NOT NULL
    CHECK(mode IN ('Conservation','Expansion')), PRIMARY KEY(cycle,house)
);
-- An additional title needs a dated source. A historic profile is never inferred from its story.
CREATE TABLE eco_world_records (
  fief text PRIMARY KEY REFERENCES fiefs, house text NOT NULL REFERENCES houses,
  title_since timestamptz NOT NULL, source text NOT NULL CHECK(source<>''),
  profile text CHECK(profile IN ('Agricole','Industriel','Minier rare','Mixte','Stratégique stérile'))
);
CREATE TABLE eco_operations (
  id text PRIMARY KEY, cycle integer REFERENCES eco_cycles, kind text NOT NULL, actor uuid REFERENCES accounts,
  label text NOT NULL, detail jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
-- Both endpoints are mandatory. A delivered convoy can change the depot of physical goods.
CREATE TABLE eco_moves (
  operation text REFERENCES eco_operations, line integer NOT NULL CHECK(line>0),
  resource text NOT NULL CHECK(resource IN ('C','V','A','N')), quantity integer NOT NULL CHECK(quantity>0),
  debit text NOT NULL, credit text NOT NULL, fief text REFERENCES fiefs, arrival_fief text REFERENCES fiefs, PRIMARY KEY(operation,line),
  CHECK(debit<>credit), CHECK((resource='C')=(fief IS NULL)),
  CHECK(arrival_fief IS NULL OR (resource<>'C' AND debit LIKE 'transit:%')),
  CHECK(debit ~ '^(source|maison|personne|guilde|imperium|séquestre|transit):.+' AND credit ~ '^(puits|maison|personne|guilde|imperium|séquestre|transit):.+')
);
CREATE INDEX eco_debits ON eco_moves(debit,fief,resource);
CREATE INDEX eco_credits ON eco_moves(credit,fief,resource);
CREATE INDEX eco_depot_moves ON eco_moves(fief,resource) WHERE fief IS NOT NULL;
CREATE FUNCTION eco_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Une écriture publiée est immuable.'; END $$;
CREATE TRIGGER eco_moves_history BEFORE UPDATE OR DELETE ON eco_moves FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE TRIGGER eco_op_history BEFORE UPDATE OR DELETE ON eco_operations FOR EACH ROW EXECUTE FUNCTION eco_immutable();
CREATE VIEW eco_balances AS
SELECT owner,resource,fief,sum(delta)::bigint AS total FROM (
  SELECT debit AS owner,resource,fief,-quantity::bigint AS delta FROM eco_moves
  UNION ALL SELECT credit,resource,coalesce(arrival_fief,fief),quantity FROM eco_moves
) entries GROUP BY owner,resource,fief;
CREATE TABLE eco_buildings (
  fief text REFERENCES fiefs, kind text NOT NULL CHECK(kind IN ('entrepôt','fortification','exploitation')),
  active_from integer NOT NULL CHECK(active_from>0), damaged boolean NOT NULL DEFAULT false,
  source text NOT NULL, PRIMARY KEY(fief,kind)
);
CREATE TABLE eco_projects (
  id uuid PRIMARY KEY, cycle integer NOT NULL REFERENCES eco_cycles, house text NOT NULL REFERENCES houses,
  fief text NOT NULL REFERENCES fiefs, actor uuid NOT NULL REFERENCES accounts, task text NOT NULL CHECK(task IN ('réparer','entrepôt')),
  building text NOT NULL, state text NOT NULL DEFAULT 'préparé' CHECK(state IN ('préparé','exécuté','écarté','retiré')),
  reason text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX eco_project_slot ON eco_projects(cycle,fief) WHERE state IN ('préparé','exécuté');
CREATE TABLE eco_offers (
  id uuid PRIMARY KEY, cycle integer NOT NULL REFERENCES eco_cycles, fief text NOT NULL REFERENCES fiefs,
  seller text NOT NULL, actor uuid NOT NULL REFERENCES accounts, resource text NOT NULL CHECK(resource IN ('V','A','N')),
  quantity integer NOT NULL CHECK(quantity>0), price integer NOT NULL CHECK(price>0),
  state text NOT NULL DEFAULT 'ouverte' CHECK(state IN ('ouverte','vendue','retirée','expirée')),
  buyer text, accepted_by uuid REFERENCES accounts, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX eco_offers_depot ON eco_offers(fief,cycle,state);
CREATE TABLE eco_freight (
  id uuid PRIMARY KEY, cycle integer NOT NULL REFERENCES eco_cycles, house text NOT NULL REFERENCES houses,
  actor uuid NOT NULL REFERENCES accounts, origin text NOT NULL REFERENCES fiefs, destination text NOT NULL REFERENCES fiefs,
  v integer NOT NULL CHECK(v BETWEEN 0 AND 8), a integer NOT NULL CHECK(a BETWEEN 0 AND 8),
  n integer NOT NULL CHECK(n BETWEEN 0 AND 8), CHECK(v+a+n BETWEEN 1 AND 8), CHECK(origin<>destination),
  state text NOT NULL DEFAULT 'préparé' CHECK(state IN ('préparé','en transit','livré','retiré')),
  departed integer REFERENCES eco_cycles, delivered integer REFERENCES eco_cycles, reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX eco_freight_pending ON eco_freight(cycle,created_at,id) WHERE state IN ('préparé','en transit');
CREATE VIEW eco_reserves AS SELECT owner,fief,resource,sum(quantity)::bigint AS reserved FROM (
  SELECT seller AS owner,fief,resource,quantity FROM eco_offers o JOIN eco_cycles c ON c.number=o.cycle
    WHERE o.state='ouverte' AND c.state='ouvert' AND statement_timestamp()<c.ends
  UNION ALL SELECT 'maison:'||f.house,f.origin,l.resource,l.quantity FROM eco_freight f
    CROSS JOIN LATERAL (VALUES('V',f.v),('A',f.a),('N',f.n)) l(resource,quantity)
    WHERE f.state='préparé' AND l.quantity>0
) reserved_units GROUP BY owner,fief,resource;
CREATE VIEW eco_positions AS SELECT b.*,coalesce(r.reserved,0)::bigint AS reserved,
  (b.total-coalesce(r.reserved,0))::bigint AS available FROM eco_balances b
  LEFT JOIN eco_reserves r ON r.owner=b.owner AND r.fief=b.fief AND r.resource=b.resource;
CREATE FUNCTION eco_register_grant(g grants) RETURNS void LANGUAGE plpgsql AS $$
DECLARE op text := 'dotation/'||g.kind||'/'||g.beneficiary; dest text;
  location text; ins text;
BEGIN
  IF g.kind NOT IN ('personnage','trésor','premier-fief') THEN RETURN; END IF;
  dest := CASE WHEN g.kind='personnage' THEN 'personne:' ELSE 'maison:' END || g.beneficiary;
  INSERT INTO eco_operations(id,kind,label,detail) VALUES(op,'dotation','Dotation reconnue',
    jsonb_build_object('acte',g.source,'type',g.kind,'version',g.rules))
    ON CONFLICT DO NOTHING RETURNING id INTO ins;
  IF ins IS NULL THEN RETURN; END IF;
  IF g.kind='premier-fief' THEN
    SELECT details->>'planète' INTO location FROM acts
      WHERE id::text=g.source AND house=g.beneficiary AND kind='investiture';
    IF location IS NULL THEN RAISE EXCEPTION 'Acte d’investiture introuvable pour la dotation %',op; END IF;
  END IF;
  INSERT INTO eco_moves(operation,line,resource,quantity,debit,credit,fief)
    SELECT op,n,r,(g.goods->>k)::int,'source:dotation',dest,CASE WHEN r='C' THEN NULL ELSE location END
    FROM (VALUES (1,'C','crédits'),(2,'V','vivres'),(3,'A','alliages'),(4,'N','Nacre')) vals(n,r,k)
    WHERE g.goods ? k AND (g.goods->>k)::int<>0;
END $$;
CREATE FUNCTION eco_new_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS(SELECT FROM eco_cycles WHERE state='ouvert' AND statement_timestamp()>=starts AND statement_timestamp()<ends) AND EXISTS(SELECT FROM campaign WHERE kind='test') THEN
    PERFORM eco_register_grant(NEW);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER eco_grant_after_recognition AFTER INSERT ON grants FOR EACH ROW EXECUTE FUNCTION eco_new_grant();
