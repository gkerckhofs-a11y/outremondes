import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { available, latestCycle, post } from './economy-ledger'
import { imperialRecipe } from './imperial-appointments'
import { commissionSql, ministersSql, type Commission } from './imperial-commissions'
import { member, memberSql, uuid } from './politics'

export const imperialTreasury = 'imperium:trésor'
const guardSource = 'imperium-garde/'

export const fiscalLawsSql = `SELECT f.document,t.title,f.rate,f.first_cycle,f.last_cycle
  FROM fiscal_imperial_terms f JOIN political_texts t ON t.id=f.document
  WHERE t.kind='loi' AND t.state='publié'`
const ledger = `SELECT o.id operation,o.cycle,o.detail->>'fief' fief,f.name,o.detail->>'amount' AS due,
  coalesce(paid.amount,0) paid,o.detail->>'rate' AS rate,o.detail->>'gross' AS gross
  FROM eco_operations o JOIN fiefs f ON f.id=o.detail->>'fief'
  LEFT JOIN LATERAL (
    SELECT sum(m.quantity)::int AS amount FROM eco_moves m
    WHERE m.operation=o.id AND m.resource='C' AND m.debit='maison:'||$1 AND m.credit='imperium:trésor'
  ) paid ON true
  WHERE o.kind='contribution-impériale' AND o.detail->>'house'=$1 AND o.detail->>'document'=$2::text`

export const enactedGuardLawsSql = `SELECT t.id,t.title,t.body,t.decision_at FROM political_texts t
  WHERE t.kind='loi' AND t.state='publié'
  AND (SELECT count(DISTINCT p.constituency) FROM political_polls p WHERE p.document=t.id
    AND p.round=CASE WHEN t.reexamined THEN 2 ELSE 1 END AND p.result='adopté'
    AND p.constituency IN ('lords','guildes'))=2`

type Scope = { house:string; law:string }
export async function fiscalReceipts(db: Db, scope: Scope) {
  return rows(db,ledger+' ORDER BY o.cycle DESC,f.name,o.id',[scope.house,scope.law])
}

export const imperialGuardRoster = `SELECT g.id,g.depot,coalesce(nullif(g.display_name,''),g.id) name,f.name depot_name,
    (SELECT count(*)::int FROM war_units u WHERE u.army=g.id AND u.retired IS NULL) strength
  FROM war_groups g JOIN fiefs f ON f.id=g.depot WHERE g.house IS NULL AND g.place IS NULL AND g.orbit IS NULL AND NOT g.orbital`

const authorizedGuard = `SELECT a.*,g.name,g.depot,g.depot_name,g.strength,m.name commander_name,l.title,
    p.id posting,p.commission,p.withdrawn_at
  FROM imperial_guard_authorizations a JOIN (${imperialGuardRoster}) g ON g.id=a.army
  JOIN political_texts l ON l.id=a.law AND l.kind='loi' AND l.state='publié'
  LEFT JOIN (${memberSql}) m ON m.person=a.commander AND m.account=a.commander_account
  LEFT JOIN imperial_guard_postings p ON p.army=a.army AND p.cycle=a.cycle`

export async function guardOptions(db: Db, cycle:number) {
  return rows(db,authorizedGuard+
    ' WHERE a.cycle=$1 AND p.id IS NULL AND g.strength BETWEEN 1 AND 3 AND m.person IS NOT NULL ORDER BY g.name',[cycle])
}

export async function commissionGuard(db: Db, commission:string) {
  return rows(db,`SELECT a.army,a.cycle,g.name,g.depot_name,l.title,m.name commander_name,p.purpose,p.withdrawn_at,
      (p.withdrawn_at IS NULL AND e.state='ouvert' AND now()>=e.starts AND now()<e.ends
       AND c.active AND g.strength BETWEEN 1 AND 3 AND m.person IS NOT NULL AND l.state='publié'
       AND NOT EXISTS(SELECT 1 FROM war_units u WHERE u.army=a.army AND u.retired IS NULL AND u.paid_at IS DISTINCT FROM a.cycle)
       AND NOT EXISTS(SELECT 1 FROM war_blockades b WHERE b.fief=g.depot AND b.cycle IN (a.cycle-1,a.cycle))) IS TRUE available
    FROM imperial_guard_postings p JOIN imperial_guard_authorizations a USING(army,cycle)
    JOIN (${commissionSql}) c ON c.id=p.commission
    JOIN eco_cycles e ON e.number=a.cycle JOIN political_texts l ON l.id=a.law
    LEFT JOIN (${imperialGuardRoster}) g ON g.id=a.army
    LEFT JOIN (${memberSql}) m ON m.person=a.commander AND m.account=a.commander_account
    WHERE p.commission=$1 ORDER BY a.cycle DESC,p.assigned_at DESC`,[commission])
}

function demand(value:unknown, detail:string):asserts value {
  requireThat(value,'délégation-impériale',detail)
}

export async function imperialDelegationAction(db: Db, actor: Actor, f: Fields) {
  demand(await imperialRecipe(db),'Les délégations impériales sont fermées.')
  const op=field(f,'operation',40)
  if (op==='autoriser-garde') {
    await permit(db,actor,'régie')
    const army=field(f,'legion',200), law=field(f,'loi',36), account=field(f,'commandant',36)
    const clause=field(f,'clause',1000), raw=field(f,'plafond',9)
    const credits=Number(raw), cycle=await latestCycle(db)
    demand(/^\d{1,9}$/.test(raw) && credits>0 && cycle?.trading && uuid(law) && uuid(account),
      'Un cycle ouvert, une loi, un commandant et un plafond entier sont requis.')
    const formation=await one(db,imperialGuardRoster+' AND g.id=$1',[army])
    const commander=await member(db,account)
    const enacted=await one(db,enactedGuardLawsSql+' AND t.id=$1',[law])
    demand(formation && formation.strength>=1 && formation.strength<=3 && commander?.name,
      'Choisissez une légion du registre impérial et un commandant actif.')
    demand(enacted?.body.includes(clause) && clause.includes(formation.name) && clause.includes(commander.name) &&
      RegExp('(?:^|[^0-9])'+credits+'\\s*(?:C\\b|crédits?\\b)','i').test(clause),
      'Citez la clause votée qui nomme cette légion, son commandant et son plafond en crédits.')
    const registered=await one(db,`INSERT INTO imperial_guard_authorizations
      (army,cycle,law,clause,commander,commander_account,credits,registrar) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT(army,cycle) DO NOTHING RETURNING army`,
      [army,cycle.number,law,clause,commander.person,account,credits,actor.id])
    demand(registered,'Cette légion a déjà une autorisation pour ce cycle.')
    await audit(db,actor.id,'garde.autorisation',army,clause)
    return
  }

  const id=field(f,'dossier',36)
  demand(uuid(id),'Mandat de commissariat invalide.')
  const commission=await one<Commission>(db,commissionSql+' WHERE c.id=$1',[id])
  const player=await member(db,actor.id)
  demand(commission?.published_at && player,'Mandat de commissariat indisponible.')
  const offices=await rows(db,ministersSql+' AND a.nominee_account=$1',[actor.id])
  const argentier=offices.find(m=>m.office==='argentier'), marshal=offices.find(m=>m.office==='marechal')
  const own=commission.candidate_account===actor.id && commission.candidate===player.person

  if(op==='déléguer-fiscalité') {
    const law=field(f,'loi',36), purpose=field(f,'motif',1000)
    demand(argentier && commission.active && uuid(law),'Le Grand Argentier délègue la fiscalité d’un commissariat actif.')
    demand(await one(db,fiscalLawsSql+' AND f.document=$1',[law]),'Choisissez une loi fiscale impériale publiée.')
    const delegation=await one(db,`INSERT INTO imperial_fiscal_delegations(id,commission,law,registrar,purpose)
      VALUES(gen_random_uuid(),$1,$2,$3,$4) ON CONFLICT(commission,law) WHERE withdrawn_at IS NULL DO NOTHING RETURNING id`,
      [id,law,argentier.document,purpose])
    demand(delegation,'Cette loi est déjà déléguée à ce commissariat.')
    await notify(db,commission.candidate_account,'Le Grand Argentier vous a confié un contrôle fiscal impérial.')
  } else if(op==='retirer-fiscalité') {
    demand(argentier,'Le Grand Argentier peut retirer cette délégation.')
    const delegate=field(f,'delegation',36)
    demand(uuid(delegate) && await one(db,`UPDATE imperial_fiscal_delegations SET withdrawn_at=now(),withdrawn_by=$3
      WHERE id=$1 AND commission=$2 AND withdrawn_at IS NULL RETURNING id`,[delegate,id,argentier.document]),
      'Cette délégation est indisponible.')
  } else if (op==='consigner-contrôle') {
    const delegate=field(f,'delegation',36), operation=field(f,'écriture',300), note=field(f,'note',1000), reference=field(f,'référence',36)
    demand(own && commission.active && uuid(delegate) && uuid(reference),'Une délégation fiscale active du Commissaire est nécessaire.')
    const scope=await one(db,`SELECT d.law FROM imperial_fiscal_delegations d
      JOIN (${fiscalLawsSql}) l ON l.document=d.law
      WHERE d.id=$1 AND d.commission=$2 AND d.withdrawn_at IS NULL`,[delegate,id])
    demand(scope && await one(db,ledger+' AND o.id=$3',[commission.house,scope.law,operation]),
      'Cette écriture impériale ne relève pas de votre délégation.')
    const finding=await one(db,`INSERT INTO imperial_fiscal_findings(id,delegation,operation,author,note)
      VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING RETURNING id`,[reference,delegate,operation,player.person,note])
    if(!finding) {
      demand(await one(db,`SELECT 1 FROM imperial_fiscal_findings WHERE id=$1 AND delegation=$2
        AND operation=$3 AND author=$4 AND note=$5`,[reference,delegate,operation,player.person,note]),'Cette référence est déjà utilisée.')
      return
    }
  } else if(op==='affecter-garde') {
    const army=field(f,'legion',200), purpose=field(f,'motif',1000), cycle=await latestCycle(db)
    demand(marshal && commission.active && cycle?.trading,'Le Maréchal affecte une escorte à un commissariat actif pendant le cycle ouvert.')
    const order=await one(db,authorizedGuard+' WHERE a.army=$1 AND a.cycle=$2',[army,cycle.number])
    demand(order && !order.posting && order.commander_name && order.strength>=1 && order.strength<=3,'Cette légion impériale n’est pas disponible pour ce cycle.')
    demand(!await one(db,'SELECT 1 FROM war_blockades WHERE fief=$1 AND cycle IN ($2-1,$2)',[order.depot,cycle.number]),'Le dépôt de la légion est sous blocus.')
    const cohorts=order.strength
    demand(order.credits>=cohorts && await available(db,imperialTreasury,'C')>=cohorts &&
      await available(db,imperialTreasury,'V',order.depot)>=cohorts,
      'Le plafond voté, les crédits et les vivres impériaux doivent couvrir l’escorte.')
    const operation=guardSource+cycle.number+'/'+army
    await post(db,{id:operation,cycle:cycle.number,kind:'entretien-garde-impériale',label:'Entretien de la Garde impériale',actor:actor.id,
      detail:{commission:id,army,house:commission.house,commander:order.commander,law:order.law,cohorts}},
      [{asset:'C',units:cohorts,from:imperialTreasury,to:'puits:entretien'},{asset:'V',units:cohorts,fief:order.depot,from:imperialTreasury,to:'puits:entretien'}])
    await db.query('UPDATE war_units SET paid_at=$2,arrears=0 WHERE army=$1 AND retired IS NULL',[army,cycle.number])
    await db.query(`INSERT INTO imperial_guard_postings(id,army,cycle,commission,marshal,operation,purpose)
      VALUES(gen_random_uuid(),$1,$2,$3,$4,$5,$6)`,[army,cycle.number,id,marshal.document,operation,purpose])
    await notify(db,commission.candidate_account,'Le Maréchal a affecté une escorte de Garde à votre commissariat.')
    if(order.commander_account!==commission.candidate_account) await notify(db,order.commander_account,'Votre légion est affectée à une mission d’escorte impériale.')
  } else if(op==='rappeler-garde') {
    const army=field(f,'legion',200), cycle=await latestCycle(db)
    demand(marshal && cycle?.trading && await one(db,`UPDATE imperial_guard_postings SET withdrawn_at=now(),withdrawn_by=$4
      WHERE army=$1 AND cycle=$2 AND commission=$3 AND withdrawn_at IS NULL RETURNING id`,[army,cycle.number,id,marshal.document]),'Cette escorte ne peut plus être rappelée.')
  } else demand(false,'Opération de délégation inconnue.')
  await audit(db,actor.id,'imperium.'+op,id)
}
