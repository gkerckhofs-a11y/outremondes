import {activeHouseMemberSql,houseAdministrationMandate} from './house-mandates'
import { createHash } from 'node:crypto'
import { allowed, audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeMember, authority, available, economyTest, houseAccount, latestCycle, post } from './economy-ledger'
import { isLord } from './war-command'

export function levyAmount(net: number, rate: number, cap: number, exempt: boolean) {
  requireThat([net,rate,cap].every(Number.isSafeInteger) && rate>=0 && cap>=0,'impôt','Barème fiscal invalide.')
  return exempt ? 0 : Math.min(Math.max(0,net),rate,cap)
}
export async function fiscalScope(db: Db, a: Actor) {
  const member = await activeMember(db,a.id)
  if (!member) return
  const lord = await isLord(db,member)
  const delegate = Boolean(await one(db,activeHouseMemberSql,[a.id,member.house])) && Boolean(await one(db,"SELECT 1 FROM people WHERE id=$1 AND profession='BANQUIER_COURTIER'",[member.id])) &&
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
  requireThat(await economyTest(db),'campagne','Les actes fiscaux ne sont pas ouverts pour cette campagne.')
  if(f.operation==='loi-impériale')return recognizeImperial(db,a,f)
  const scope=await fiscalScope(db,a)
  if (f.operation==='mandat') {
    requireThat(scope?.lord,'mandat','Le titulaire désigne son Argentier.')
    const p=await one(db,"SELECT account,profession FROM people WHERE house=$1 AND id=$2 FOR UPDATE",[scope.house,f.person])
    requireThat(p && ['accorder','retirer'].includes(f.mode),'argentier','Choisissez un Argentier de votre Maison.')
    if(f.mode==='accorder'){
      requireThat(p.profession==='BANQUIER_COURTIER'&&p.account!==a.id&&await one(db,activeHouseMemberSql,[p.account,scope.house]),'argentier','Choisissez un autre Argentier actif de votre Maison.')
      requireThat(!await allowed(db,{id:p.account,elevated:false},houseAdministrationMandate,scope.house),'mandat','Le droit fiscal est déjà couvert par l’administration.')
      if(!(await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'fiscalité',$2) ON CONFLICT DO NOTHING",[p.account,scope.house])).rowCount)return
    }
    else if(!(await db.query("DELETE FROM mandates WHERE account=$1 AND role='fiscalité' AND scope=$2",[p.account,scope.house])).rowCount)return
    await audit(db,a.id,'fiscalité.mandat',scope.house,p.account+' · '+f.mode)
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
  if(f.operation==='qualifier-tribut') {
    await permit(db,a,'régie')
    const start=integer(f.debut,1),end=integer(f.fin,start),due=integer(f.montant,1)
    requireThat(pact.clauses.includes(reason) && ['même','distincte'].includes(f.portee) && start>((await latestCycle(db))?.number??0),'tribut','Choisissez la clause signée, sa qualification et une période future.')
    await db.query('INSERT INTO fiscal_tribute_terms(vassal,homage,clause,first_cycle,last_cycle,due,same_obligation,registrar) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
      [vassal,homage,reason,start,end,due,f.portee==='même',a.id])
  } else if (f.operation==='reconnaître') {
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
export async function applicablePolicies(db: Db, n: number, house?: string) {
  const result=await rows(db,`SELECT r.*,p.revision,p.first_cycle,p.last_cycle,p.exempt_until,p.rate
    FROM fiscal_current_rights r JOIN LATERAL (SELECT * FROM fiscal_policies p WHERE p.vassal=r.vassal AND p.homage=r.homage
      AND p.first_cycle<=$1 ORDER BY p.first_cycle DESC,p.revision DESC LIMIT 1) p ON true
    WHERE (p.last_cycle IS NULL OR p.last_cycle>=$1) AND ($2::text IS NULL OR $2 IN (r.liege,r.vassal))
    ORDER BY r.vassal`,[n,house ?? null])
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

export function imperialContribution(gross:number,admin:number,rate:number) {
  requireThat([gross,admin,rate].every(n=>Number.isSafeInteger(n)&&n>=0) && rate<=20,'impôt','Taux impérial en dehors de la règle 42.')
  return Math.min(Math.max(0,gross-admin),Math.floor(gross*rate/100))
}
export async function imperialPolicy(db:Db,cycle:number) {
  return one(db,`SELECT p.document,p.rate,p.clause FROM
    (SELECT * FROM fiscal_imperial_terms WHERE first_cycle<=$1 ORDER BY first_cycle DESC LIMIT 1) p
    JOIN political_texts t ON t.id=p.document AND t.kind='loi' AND t.state='publié'
    WHERE p.last_cycle IS NULL OR p.last_cycle>=$1`,[cycle])
}
async function recognizeImperial(db:Db,a:Actor,f:Fields) {
  await permit(db,a,'régie')
  const rate=integer(f.taux),first=integer(f.debut,1),last=f.fin?integer(f.fin,first):null,clause=field(f,'motif',1000)
  const law=await one(db,"SELECT body FROM political_texts WHERE id=$1 AND kind='loi' AND state='publié'",[f.document])
  requireThat(law && law.body.includes(clause) && rate<=20 && new RegExp('(?:^|[^0-9])'+rate+'\\s*%').test(clause),'loi','Citez la clause publiée qui fixe ce taux sur les recettes des fiefs.')
  requireThat(first>((await latestCycle(db))?.number??0),'cycle','Le paramètre prend effet à une ouverture future.')
  await db.query('INSERT INTO fiscal_imperial_terms(document,first_cycle,last_cycle,rate,clause,registrar) VALUES($1,$2,$3,$4,$5,$6)',[f.document,first,last,rate,clause,a.id])
  await audit(db,a.id,'fiscalité.loi',f.document,clause)
}
export async function postTributes(db:Db,cycle:number) {
  const terms=await rows(db,`SELECT t.*,o.overlord FROM fiscal_tribute_terms t JOIN homages o ON o.house=t.vassal AND o.version=t.homage AND o.decision='accepté'
    JOIN houses h ON h.id=t.vassal AND h.overlord=o.overlord AND h.state IN ('historique','reconnu')
    JOIN houses l ON l.id=o.overlord AND l.state IN ('historique','reconnu')
    WHERE $1 BETWEEN t.first_cycle AND t.last_cycle AND NOT EXISTS(SELECT FROM homages z WHERE z.house=t.vassal AND z.version>t.homage)
    ORDER BY t.vassal,t.homage,t.clause`,[cycle])
  const matchedByHouse=new Map<string,number>(),result=[]
  for(const t of terms) {
    await checkAncestry(db,t.vassal)
    const levy=Number((await one(db,'SELECT coalesce(sum(levy),0) AS total FROM fiscal_assessments WHERE cycle=$1 AND vassal=$2 AND homage=$3',[cycle,t.vassal,t.homage]))?.total)
    const used=matchedByHouse.get(t.vassal)??0,matched=t.same_obligation?Math.min(t.due,levy-used):0
    matchedByHouse.set(t.vassal,used+matched)
    const paid=Math.min(t.due-matched,await available(db,houseAccount(t.vassal),'C')),shortfall=t.due-matched-paid
    const id=['tribut',cycle,t.vassal,t.homage,createHash('sha256').update(t.clause).digest('hex')].join('/')
    const detail={vassal:t.vassal,liege:t.overlord,clause:t.clause,due:t.due,matched,paid,shortfall}
    await post(db,{id,cycle,kind:'tribut',label:'Tribut d’hommage',detail},[{asset:'C',units:paid,from:houseAccount(t.vassal),to:houseAccount(t.overlord)}])
    await db.query('INSERT INTO fiscal_tribute_receipts VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[cycle,t.vassal,t.homage,t.clause,t.overlord,t.due,matched,paid,shortfall,id])
    result.push(detail)
  }
  return result
}
