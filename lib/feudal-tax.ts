import { allowed, audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeMember, authority, economyTest, houseAccount, latestCycle, post } from './economy-ledger'
import { isLord } from './war-command'

export function levyAmount(net: number, rate: number, cap: number, exempt: boolean) {
  requireThat([net,rate,cap].every(Number.isSafeInteger) && rate>=0 && cap>=0,'impôt','Barème fiscal invalide.')
  return exempt ? 0 : Math.min(Math.max(0,net),rate,cap)
}
export async function fiscalScope(db: Db, a: Actor) {
  const member = await activeMember(db,a.id)
  if (!member) return
  const lord = await isLord(db,member)
  const delegate = Boolean(await one(db,"SELECT 1 FROM people WHERE id=$1 AND profession='BANQUIER_COURTIER'",[member.id])) &&
    await allowed(db,a,'fiscalité',member.house)
  const read = lord || delegate || (await authority(db,a,member.house)).read
  return read ? {house:member.house,write:lord || delegate,lord} : undefined
}
async function checkAncestry(db: Db, house: string) {
  const cycle = await one(db,`WITH RECURSIVE chain(id,parent) AS (
    SELECT id,overlord FROM houses WHERE id=$1 UNION ALL SELECT h.id,h.overlord FROM houses h JOIN chain c ON h.id=c.parent
  ) CYCLE id SET repeated USING visited SELECT 1 FROM chain WHERE repeated LIMIT 1`,[house])
  requireThat(!cycle,'allégeance','Le registre contient une allégeance circulaire.')
}
const integer = (raw: string, min=0) => {
  const n=Number(raw)
  requireThat(/^\d{1,9}$/.test(raw) && Number.isSafeInteger(n) && n>=min,'nombre','Nombre entier invalide.')
  return n
}
export async function fiscalAction(db: Db, a: Actor, f: Fields) {
  requireThat(await economyTest(db),'campagne','Cette opération relève de la campagne d’essai.')
  const scope=await fiscalScope(db,a)
  if (f.operation==='mandat') {
    requireThat(scope?.lord,'mandat','Le titulaire désigne son Argentier.')
    const p=await one(db,"SELECT account FROM pro_players WHERE house=$1 AND profession='BANQUIER_COURTIER' AND id=$2",[scope.house,f.person])
    requireThat(p && ['accorder','retirer'].includes(f.mode),'argentier','Choisissez un Argentier de votre Maison.')
    if(f.mode==='accorder') await db.query("INSERT INTO mandates VALUES($1,'fiscalité',$2) ON CONFLICT DO NOTHING",[p.account,scope.house])
    else await db.query("DELETE FROM mandates WHERE account=$1 AND role='fiscalité' AND scope=$2",[p.account,scope.house])
    await audit(db,a.id,'fiscalité.mandat',scope.house,f.mode)
    return
  }
  const vassal=field(f,'vassal',160), homage=integer(f.hommage,1)
  await checkAncestry(db,vassal)
  const pact=await one(db,`SELECT o.*,h.name FROM homages o JOIN houses h ON h.id=o.house AND h.overlord=o.overlord
    JOIN houses l ON l.id=o.overlord AND l.state IN ('historique','reconnu')
    WHERE o.house=$1 AND o.version=$2 AND o.decision='accepté' AND h.state IN ('historique','reconnu')
    AND NOT EXISTS(SELECT FROM homages next WHERE next.house=o.house AND next.version>o.version)`,[vassal,homage])
  requireThat(pact,'hommage','Cet hommage direct doit être reconnu et courant.')
  const reason=field(f,'motif',1000)
  if (f.operation==='reconnaître') {
    await permit(db,a,'régie')
    const cap=integer(f.plafond)
    requireThat(cap<=1 && pact.clauses.includes(reason),'clause','Citez la clause fiscale reconnue, telle que signée dans l’hommage.')
    requireThat(!await one(db,'SELECT 1 FROM fiscal_rights WHERE vassal=$1 AND homage=$2',[vassal,homage]),'clause','Ce droit est déjà enregistré.')
    await db.query('INSERT INTO fiscal_rights(vassal,homage,liege,ceiling,basis,registrar) VALUES($1,$2,$3,$4,$5,$6)',[vassal,homage,pact.overlord,cap,reason,a.id])
  } else {
    requireThat(f.operation==='politique' && scope && scope.house===pact.overlord && scope.write,'mandat','Mandat fiscal requis dans la Maison suzeraine.')
    const right=await one(db,'SELECT * FROM fiscal_current_rights WHERE vassal=$1 AND homage=$2',[vassal,homage])
    const rate=integer(f.taux), start=integer(f.debut,1), end=f.fin?integer(f.fin,start):null, exempt=f.exemption?integer(f.exemption,start):null
    requireThat(right && rate<=right.ceiling && start>((await latestCycle(db))?.number??0) && (!end||!exempt||exempt<=end),'clause','Respectez le plafond et choisissez une période future.')
    const last=await one(db,'SELECT revision,first_cycle FROM fiscal_policies WHERE vassal=$1 AND homage=$2 ORDER BY revision DESC LIMIT 1',[vassal,homage])
    const revision=integer(f.version)
    requireThat(revision===(last?.revision??0),'version','Une décision plus récente doit être relue.')
    await db.query(`INSERT INTO fiscal_policies(vassal,homage,revision,first_cycle,last_cycle,rate,exempt_until,reason,signer)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[vassal,homage,revision+1,start,end,rate,exempt,reason,a.id])
    await db.query(`INSERT INTO notifications(account,body) SELECT p.account,$3 FROM titles t JOIN people p ON p.id=t.person
      WHERE t.house IN ($1,$2) AND t.ended_at IS NULL AND p.account IS NOT NULL`,[vassal,pact.overlord,
      'Acte fiscal pour '+pact.name+' à partir du cycle '+start+' · '+rate+' C par fief. Consultez le Conseil féodal.'])
  }
  await audit(db,a.id,'fiscalité.'+f.operation,vassal,reason)
}
export async function applicablePolicies(db: Db, n: number) {
  const result=await rows(db,`SELECT r.*,p.revision,p.first_cycle,p.last_cycle,p.exempt_until,p.rate
    FROM fiscal_current_rights r JOIN LATERAL (SELECT * FROM fiscal_policies p WHERE p.vassal=r.vassal AND p.homage=r.homage
      AND p.first_cycle<=$1 ORDER BY p.first_cycle DESC,p.revision DESC LIMIT 1) p ON true
    WHERE p.last_cycle IS NULL OR p.last_cycle>=$1 ORDER BY r.vassal`,[n])
  for(const r of result) await checkAncestry(db,r.vassal)
  return new Map(result.map(r=>[String(r.vassal),r]))
}
type Right = Awaited<ReturnType<typeof applicablePolicies>> extends Map<string,infer R> ? R : never
export async function postLevy(db: Db,n:number,fief:string,right:Right,gross:number,admin:number,imperial:number) {
  const net=Math.max(0,gross-admin-imperial), levy=levyAmount(net,right.rate,right.ceiling,right.exempt_until!==null && n<=right.exempt_until)
  const operation='impôt-féodal/'+n+'/'+fief
  await post(db,{id:operation,cycle:n,kind:'impôt-féodal',label:'Impôt féodal', detail:{fief,vassal:right.vassal,suzerain:right.liege,hommage:right.homage,version:right.revision,gross,admin,imperial,net,levy}},
    [{asset:'C',units:levy,from:houseAccount(right.vassal),to:houseAccount(right.liege)}])
  await db.query(`INSERT INTO fiscal_assessments(cycle,fief,vassal,homage,revision,liege,gross,admin,imperial,net,levy,operation)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT(cycle,fief) DO NOTHING`,[n,fief,right.vassal,right.homage,right.revision,right.liege,gross,admin,imperial,net,levy,operation])
  return {liege:right.liege,vassal:right.vassal,revision:right.revision,homage:right.homage,net,levy}
}
