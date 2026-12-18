import {pool,transaction,one,rows,requireThat,notify,allowed,type Db,type Actor,type Fields} from './db'
import {activeMember,available,post,houseAccount,personalAccount,economyTest,latestCycle} from './economy-ledger'
import {houseAdministrator,houseLeader} from './feudal-v54'
import {splitPrize} from './course-rules'
import {uuid} from './professional'

const escrow=(id:string)=>'séquestre:prise/'+id
const manager=async(db:Db,a:Actor,h:string)=>!!await houseLeader(db,a,h)||await houseAdministrator(db,a,h)
const saleSql=`SELECT r.*,i.person,i.house,i.demand,p.account captive,p.sheet->>'nom' traveller,h.name origin
 FROM ransom_sales r JOIN corsair_incidents i USING(journey)
 JOIN people p ON p.id=i.person JOIN houses h ON h.id=i.house`
type Sale={journey:string;person:string;house:string;demand:number;captive:string;traveller:string;origin:string;phase:string;leader:string|null;payer:string|null;keeper:string|null;amount:number;revision:number;closes:Date}

export async function openRansom(db:Db,id:string){
  const sale=await one(db,`INSERT INTO ransom_sales(journey) VALUES($1) RETURNING closes`,[id])
  await db.query("UPDATE corsair_incidents SET state='captif',until_at=$2 WHERE journey=$1",[id,sale!.closes])
  await db.query(`INSERT INTO notifications(account,body)
    SELECT l.signer,'Prise confirmée · '||p.name||' · Maison '||h.name
    FROM corsair_draws d JOIN corsair_commissions l ON l.id=d.commission
    JOIN pro_players p ON p.id=d.person JOIN houses h ON h.id=p.house
    JOIN pro_players s ON s.account=l.signer AND s.house=l.sponsor WHERE d.journey=$1`,[id])
  await db.query(`INSERT INTO notifications(account,body)
    SELECT DISTINCT p.account,'Chambre des Rançons · '||v.name||' a été capturé. Les enchères sont ouvertes pour 24 heures.'
    FROM corsair_incidents i JOIN pro_players v ON v.id=i.person JOIN pro_players p ON p.house=i.house
    WHERE i.journey=$1 AND (p.id=i.person OR EXISTS(SELECT FROM titles t WHERE t.person=p.id AND t.ended_at IS NULL)
    OR EXISTS(SELECT FROM mandates m WHERE m.account=p.account AND m.scope=i.house AND m.role='administration-maison'))`,[id])
}

async function free(db:Db,s:Sale){
  await db.query("UPDATE ransom_sales SET phase='libéré',released=now(),revision=revision+1 WHERE journey=$1",[s.journey])
  await db.query("UPDATE corsair_incidents SET state='libéré',outcome='Liberté retrouvée',revision=revision+1 WHERE journey=$1",[s.journey])
  if(s.captive)await notify(db,s.captive,'Votre captivité prend fin. Vous êtes protégé des nouvelles prises pendant 72 heures.')
}

// Called inside the campaign write transaction. Deadlines use the scheduled close, even after downtime.
export async function settleSales(db:Db){
  const due=await rows<Sale>(db,saleSql+" WHERE r.phase<>'libéré' AND r.closes<=statement_timestamp() ORDER BY r.journey FOR UPDATE OF r")
  if(!due.length)return
  const current=await latestCycle(db),cycle=current?.trading?current.number:null
  for(const s of due){
    if(s.phase==='garde'||!s.leader){await free(db,s);continue}
    const l=await one(db,`SELECT m.sponsor FROM corsair_draws d JOIN corsair_commissions m ON m.id=d.commission WHERE d.journey=$1`,[s.journey])
    const share=!l?.sponsor||s.keeper===l.sponsor?0:splitPrize(s.amount,60).sponsor
    await post(db,{id:'prise/solde/'+s.journey,cycle,kind:'rançon',label:'Clôture des enchères',detail:{montant:s.amount}},[
      {asset:'C',units:share,from:escrow(s.journey),to:share?houseAccount(l!.sponsor):'puits:corsaires'},
      {asset:'C',units:s.amount-share,from:escrow(s.journey),to:'puits:corsaires'}])
    await notify(db,s.leader,'Votre enchère pour '+s.traveller+' a été retenue.')
    if(!s.keeper||s.keeper===s.house){await free(db,s);continue}
    const h=await one(db,"SELECT name FROM houses WHERE id=$1 AND state IN ('historique','reconnu') AND $2::timestamptz+interval '72 hours'>statement_timestamp()",[s.keeper,s.closes])
    if(!h){await free(db,s);continue}
    const r=await one(db,"UPDATE ransom_sales SET phase='garde',closes=closes+interval '72 hours',revision=revision+1 WHERE journey=$1 RETURNING closes",[s.journey])
    await db.query('UPDATE corsair_incidents SET until_at=$2 WHERE journey=$1',[s.journey,r!.closes])
    if(s.captive)await notify(db,s.captive,'Vous êtes détenu par la Maison '+h.name+'. Vous pouvez envoyer des missives.')
  }
}

export async function ransomAction(db:Db,a:Actor,f:Fields){
  requireThat(await economyTest(db),'campagne','Campagne indisponible.')
  await settleSales(db)
  const s=await one<Sale>(db,saleSql+" WHERE r.journey=$1 AND r.phase<>'libéré' FOR UPDATE OF r",[uuid(f.voyage)])
  requireThat(s&&s.revision===Number(f.version),'version','La situation a changé. Consultez la Chambre des Rançons.')
  const m=await activeMember(db,a.id)
  if(f.operation==='libérer-prise'){
    requireThat(s.phase==='garde' && (await allowed(db,a,'régie')||m&&m.house===s.keeper&&await manager(db,a,m.house)),'mandat','Libération non autorisée.')
    return free(db,s)
  }
  requireThat(m&&s.phase==='enchères'&&f.operation==='enchérir'&&['personnel','maison'].includes(f.compte),'enchère','Enchère indisponible.')
  const collective=f.compte==='maison'
  const prisoner=await captive(db,a)
  requireThat(!prisoner||(!collective&&s.person===m.id),'captivité','Seul votre rachat personnel est permis.')
  requireThat(!collective||await manager(db,a,m.house),'mandat','Cette enchère engage le trésor de la Maison.')
  const payer=collective?houseAccount(m.house):personalAccount(m.id)
  const amount=Number(f.montant)
  requireThat(Number.isSafeInteger(amount)&&amount>=Math.max(s.demand,s.amount+1)&&amount<=2147483647,'montant','Enchère trop faible ou invalide.')
  const current=await latestCycle(db)
  requireThat(await available(db,payer,'C')+(s.payer===payer?s.amount:0)>=amount,'fonds','Crédits disponibles insuffisants.')
  await post(db,{id:'prise/offre/'+s.journey+'/'+s.revision,cycle:current?.trading?current.number:null,kind:'contribution-rançon',label:'Enchère confidentielle',actor:a.id,detail:{montant:amount}},[
    ...(s.payer?[{asset:'C' as const,units:s.amount,from:escrow(s.journey),to:s.payer}]:[]),
    {asset:'C',units:amount,from:payer,to:escrow(s.journey)}])
  if(s.leader&&s.leader!==a.id)await notify(db,s.leader,'Enchère dépassée pour '+s.traveller+'. Les crédits sont libérés.')
  const r=await one(db,`UPDATE ransom_sales SET amount=$2,leader=$3,payer=$4,keeper=$5,revision=revision+1,
    closes=least(hard_stop,CASE WHEN closes<=statement_timestamp()+interval '5 minutes' THEN closes+interval '5 minutes' ELSE closes END)
    WHERE journey=$1 RETURNING closes`,[s.journey,amount,a.id,payer,collective?m.house:null])
  await db.query('UPDATE corsair_incidents SET until_at=$2 WHERE journey=$1',[s.journey,r!.closes])
}

export async function captive(db:Db,a:Actor){
  return !!await one(db,`SELECT FROM ransom_sales r JOIN corsair_incidents i USING(journey) JOIN people p ON p.id=i.person
    WHERE p.account=$1 AND r.phase<>'libéré'`,[a.id])
}

export async function ransomDesk(db:Db,a:Actor){
  const m=await activeMember(db,a.id)
  const manage=!!m&&await manager(db,a,m.house)
  const staff=await allowed(db,a,'régie')
  const jailed=await captive(db,a)
  // Never send bidder, sponsor, payer or a captive's location to the public view.
  const lots=await rows(db,`SELECT r.journey,r.revision,r.phase,r.closes,r.amount,i.demand,
    p.sheet->>'nom' traveller,h.name origin,p.account=$1 mine,r.leader=$1 leading,
    CASE WHEN r.phase='garde' AND (p.account=$1 OR $3 OR r.keeper=$2) THEN k.name END prison
    FROM ransom_sales r JOIN corsair_incidents i USING(journey) JOIN people p ON p.id=i.person
    JOIN houses h ON h.id=i.house LEFT JOIN houses k ON k.id=r.keeper
    WHERE r.phase='enchères' OR (r.phase='garde' AND (p.account=$1 OR $3 OR r.keeper=$2))
    ORDER BY r.closes`,[a.id,manage?m!.house:null,staff])
  return {lots,manage,staff,jailed,active:!!m}
}

export async function ransomEnabled(db:Db){
  return !!(await one(db,'SELECT enabled FROM ransom_settings WHERE singleton'))?.enabled
}
export async function guardCaptivity(db:Db,a:Actor,name:string,f:Fields){
  if(await one(db,"SELECT FROM ransom_sales WHERE phase<>'libéré' AND closes<=statement_timestamp() LIMIT 1"))await settleSales(db)
  if(a.elevated&&await allowed(db,a,'régie'))return
  if(['aider','lu','precepteur'].includes(name)
    ||name==='politique'&&f.operation==='message'&&f.canal==='lettre'
    ||name==='social'&&['signaler','bloquer','débloquer','bloquer-correspondant','réadmettre-correspondant'].includes(f.operation)
    ||name==='corsaires'&&f.operation==='enchérir')return
  requireThat(!await captive(db,a),'captivité','Vous êtes en captivité. Les missives et votre propre rachat restent accessibles depuis la Chambre des Rançons.')
}

export type CaptivityStatus={phase:string;deadline:string;prison:string|null;journey:string;price:number}
export async function myCaptivity(a:Actor):Promise<CaptivityStatus|null>{
  const lookup=(conn:Db)=>one(conn,`SELECT i.journey,i.until_at,r.phase,r.closes,
    CASE WHEN r.phase='garde' THEN h.name END prison,greatest(i.demand,r.amount+1) price
    FROM corsair_incidents i JOIN people p ON p.id=i.person LEFT JOIN ransom_sales r ON r.journey=i.journey
    LEFT JOIN houses h ON h.id=r.keeper WHERE p.account=$1 AND i.state='captif'
    ORDER BY i.cycle DESC LIMIT 1`,[a.id])
  let s=await lookup(pool())
  if(s?.phase && s.closes.getTime()<=Date.now()){
    s=await transaction(async conn=>{await settleSales(conn);return lookup(conn)})
  }
  if(!s||(!s.phase&&s.until_at.getTime()<=Date.now()))return null
  return {phase:s.phase??'incident',deadline:(s.closes??s.until_at).toISOString(),prison:s.prison,journey:s.journey,price:s.price}
}
