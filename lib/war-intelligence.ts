import { randomUUID } from 'node:crypto'
import { field, notify, one, requireThat, rows, type Actor,type Db,type Fields } from './db'
import { available,economyTest, personalAccount,post } from './economy-ledger'
import { requireIndividualModule } from './individual-modules'
import { finishSlots, reserveSlot, uuid, visitor,mayContact,profile } from './professional'
import { publicWorlds } from './atlas'
import { battleVerdict,type Battle } from './war-resolver'
import { auraEnabled, reserveAura, resolveAura } from './aura'

export async function intelligenceAuraTerms(db:Db) {
  if (!await auraEnabled(db)) return null
  return one<{version:string;points:number}>(db,
    "SELECT version,points FROM aura_action_policies WHERE code='renseignement-exact' AND enabled")
}

export async function intelligenceAction(db:Db,a:Actor,f:Fields) {
  const agent=await visitor(db,a)
  requireThat(await economyTest(db),'campagne','Les missions de renseignement ne sont pas ouvertes pour cette campagne.')
  requireThat(agent.profession==='ECLAIREUR_COURTIER' && agent.skills.includes('RENSEIGNEMENTS'),'métier','La mission exacte relève de l’Espion / Contre-espion.')
  if(f.operation==='couverture'){
    await requireIndividualModule(db,'renseignement',Number(f.cycle))
    const signature=field(f,'signature',80)
    requireThat(signature.length>=2 && !await one(db,"SELECT 1 FROM pro_players WHERE lower(name)=lower($1)",[signature]),'signature','Choisissez une signature de couverture distincte des noms du registre.')
    const old=await one(db,'SELECT signature FROM war_covers WHERE person=$1',[agent.id])
    requireThat(!old || old.signature===signature,'signature','La signature de couverture est déjà déposée.')
    const taken=await one(db,'SELECT person FROM war_covers WHERE lower(signature)=lower($1)',[signature])
    requireThat(!taken || taken.person===agent.id,'signature','Cette signature est déjà attribuée.')
    await db.query('INSERT INTO war_covers VALUES($1,$2) ON CONFLICT(person) DO NOTHING',[agent.id,signature]);return
  }
  const id=uuid(f.id)
  const previous=await one(db,'SELECT * FROM war_intelligence WHERE id=$1 AND agent=$2',[id,agent.id])
  if(f.operation==='transmettre') {
    requireThat(previous?.strength,'rapport','Ce rapport ne contient aucun effectif à transmettre.')
    const name=await one(db,'SELECT name FROM fiefs WHERE id=$1',[previous!.location])
    const recipient=await profile(db,uuid(f.destinataire)),method=f.signature||'nom'
    requireThat(recipient && recipient.id!==agent.id && await mayContact(db,agent.id,recipient.id) && !await one(db,'SELECT 1 FROM war_dispatch_blocks WHERE recipient=$1 AND agent=$2',[recipient.id,agent.id]),'destinataire','Cette personne est indisponible.')
    const cover=method==='couverture'?await one(db,'SELECT signature FROM war_covers WHERE person=$1',[agent.id]):null
    requireThat(method==='nom'||method==='anonyme'||cover,'signature','Déposez votre signature avant de transmettre sous couverture.')
    const signature=method==='nom'?null:method==='anonyme'?'Correspondant anonyme':cover!.signature
    const sent=await one(db,'SELECT signature FROM war_dispatches WHERE mission=$1 AND recipient=$2',[id,recipient.id])
    if(sent){requireThat(sent.signature===signature,'signature','Le rapport a déjà été transmis.');return}
    const message=randomUUID(),body='Cycle '+previous!.cycle+' · '+previous!.army+' · '+name?.name+' · '+previous!.strength+(previous!.strength===1?' cohorte':' cohortes')+' au moment du relevé.'
    await db.query("INSERT INTO political_messages(id,author,recipient,title,body) VALUES($1,$2,$3,'Rapport daté de la Table de guerre',$4)",[message,a.id,recipient.account,body])
    await db.query('INSERT INTO war_dispatches VALUES($1,$2,$3,$4)',[message,id,recipient.id,signature])
    await notify(db,recipient.account,'Une missive confidentielle vous attend.')
    return
  }
  const task=f.operation,army=field(f,'groupe',200)
  requireThat(['observer','protéger'].includes(task),'mission','Mission inconnue.')
  if(previous){requireThat(previous.army===army && previous.task===task,'référence','Cette mission est déjà consignée.');return}
  const active=await requireIndividualModule(db,'renseignement',Number(f.cycle))
  const aura=await auraEnabled(db),terms=aura?await intelligenceAuraTerms(db):null
  if (aura) requireThat(terms && f.politique===terms.version,'aura_politique',
    'La politique de coût de cette mission n’est pas ouverte ou a changé. Relisez le montant avant de confirmer.')
  else await requireIndividualModule(db,'pa',active.cycle)
  const target=await one(db,`SELECT g.house,g.place,count(u.id)::int strength FROM war_groups g JOIN war_units u ON u.army=g.id AND u.retired IS NULL
    JOIN houses h ON h.id=g.house AND h.listed WHERE g.id=$1 AND g.place IS NOT NULL GROUP BY g.id`,[army])
  requireThat(target && (await publicWorlds(db,target.place)).length && (task==='protéger'?target.house===agent.house:target.house!==agent.house),'cible','Cette cible est indisponible.')
  requireThat(!await one(db,'SELECT 1 FROM war_intelligence WHERE cycle=$1 AND agent=$2',[active.cycle,agent.id]),'mission','Votre mission de ce cycle est déjà engagée.')
  const owner=personalAccount(agent.id)
  requireThat(await available(db,owner,'C')>=1,'crédits','Cette mission demande un crédit disponible.')
  if (aura) await reserveAura(db,a,agent.id,terms!.points,'renseignement-exact','renseignement/'+id)
  else await reserveSlot(db,active.cycle,[agent.id],'analyse',id)
  const protectedTarget=await one(db,"SELECT 1 FROM war_intelligence WHERE cycle=$1 AND army=$2 AND task='protéger'",[active.cycle,army])
  await db.query('INSERT INTO war_intelligence(id,cycle,agent,army,task,strength,location,aura_cost,aura_policy) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [id,active.cycle,agent.id,army,task,task==='observer'&&!protectedTarget?target.strength:null,target.place,
      terms?.points??null,terms?.version??null])
  await post(db,{id:'mission-renseignement/'+id,cycle:active.cycle,kind:'renseignement',label:'Mission privée',actor:a.id,detail:{}},
    [{asset:'C',units:1,from:owner,to:'puits:renseignement'}])
  if (aura) await resolveAura(db,a,agent.id,'renseignement/'+id,'committed')
  else await finishSlots(db,active.cycle,'analyse',id,true)
}
export async function recordCommanders(db:Db,n:number) {
  await db.query(`INSERT INTO war_command_roll(cycle,army,person,house)
    SELECT $1,g.id,p.id,g.house FROM war_groups g LEFT JOIN war_commands c ON c.army=g.id AND c.cycle=$1
    LEFT JOIN pro_players p ON p.account=c.officer AND p.house=g.house WHERE g.place IS NOT NULL OR g.orbit IS NOT NULL`,[n])
}
export async function recordGlory(db:Db,n:number,battles:Battle[],ancestralRecaptures:Set<string>) {
  for(const entry of await rows(db,'SELECT army,house FROM war_command_roll WHERE cycle=$1 ORDER BY army',[n])) {
    const b=battles.find(x=>x.attackers.some(side=>side.group===entry.army)||x.defenders?.group===entry.army)
    if(!b)continue
    const verdict=battleVerdict(b,entry.army)
    const contested=b.type==='rencontre'||b.attackers.length>1||Boolean(b.defenders?.strength)
    const points=verdict==='victoire' && contested ? ancestralRecaptures.has(entry.army)?2:1 : 0
    await db.query('INSERT INTO war_glory VALUES($1,$2,$3,$4)',[n,entry.army,verdict,points])
  }
}

export const letterMessages = `SELECT msg.id,msg.recipient,msg.title,msg.body,msg.created_at,
  gift.amount aura_gift,gift.state aura_gift_state,
  CASE WHEN trade.mode='cadeau-crédits' THEN trade.credits END credit_gift,
  CASE WHEN trade.mode='cadeau-crédits' THEN trade.state END credit_gift_state,
  trade.expires_at<=statement_timestamp() credit_gift_expired,
  EXISTS(SELECT 1 FROM pro_players ps WHERE ps.id=trade.sender) AND
  EXISTS(SELECT 1 FROM pro_players pr WHERE pr.id=trade.recipient) AND
  NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=msg.author AND b.contact=msg.recipient)
    OR (b.contact=msg.author AND b.owner=msg.recipient)) AS credit_gift_contact,
  CASE WHEN x.signature IS NULL OR msg.author=$1 THEN msg.author END AS author,
  coalesce(x.signature,p.sheet->>'nom') sender,t.sheet->>'nom' to_name,trade.id possession_trade,x.signature IS NOT NULL AS masked,
  -- c is the other party only; incoming reports under cover have NO c row.
  -- No portrait, house, title, profile ID or reply target may identify them.
  CASE WHEN ch.state IN ('historique','reconnu') THEN ch.name END AS correspondent_house,
  CASE WHEN ct.person IS NOT NULL AND ch.state IN ('historique','reconnu') THEN c.house END AS correspondent_title_house,
  CASE WHEN ct.person IS NOT NULL AND ch.state IN ('historique','reconnu') THEN ca.kind END AS correspondent_title_act,
  CASE WHEN ct.person IS NOT NULL AND ch.state IN ('historique','reconnu') THEN
    CASE WHEN (SELECT mode FROM launch_v54 WHERE singleton)<>'legacy'
      THEN coalesce(fr.rank,ca.details->>'rang') ELSE ca.details->>'rang' END
  END AS correspondent_title_rank,
  CASE WHEN c.published AND ch.listed AND ch.state IN ('historique','reconnu')
    AND c.state IN ('actif','historique','distribution') THEN c.id END AS correspondent_profile,
  CASE WHEN c.published AND ch.listed AND ch.state IN ('historique','reconnu')
    AND c.state IN ('actif','historique','distribution') THEN c.sheet->>'portrait' END AS correspondent_portrait,
  CASE WHEN msg.recipient=$1 AND c.account<>$1 AND c.state='actif' AND ch.state IN ('historique','reconnu')
    AND EXISTS(SELECT 1 FROM accounts a JOIN seats s ON s.account=a.id AND s.house=c.house
      WHERE a.id=c.account AND a.kind<>'npc' AND a.verified AND NOT a.suspended AND s.state='actif')
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$1 AND b.contact=c.account)
      OR (b.contact=$1 AND b.owner=c.account))
    THEN c.account END AS reply_account,
  EXISTS(SELECT FROM war_dispatch_blocks b WHERE b.recipient=t.id AND b.agent=p.id) AS cover_blocked
  FROM political_messages msg JOIN people p ON p.account=msg.author LEFT JOIN people t ON t.account=msg.recipient
  LEFT JOIN war_dispatches x ON x.message=msg.id LEFT JOIN possession_trades trade ON trade.message=msg.id
  LEFT JOIN aura_gifts gift ON gift.message=msg.id
  LEFT JOIN people c ON c.id=CASE WHEN msg.author=$1 THEN t.id WHEN x.signature IS NULL THEN p.id END
  LEFT JOIN houses ch ON ch.id=c.house
  LEFT JOIN titles ct ON ct.person=c.id AND ct.house=c.house AND ct.ended_at IS NULL
  LEFT JOIN acts ca ON ca.id=ct.act AND ca.house=ct.house
  LEFT JOIN house_ranks_v54 fr ON fr.id=ct.house
  WHERE NOT msg.hidden AND msg.recipient IS NOT NULL AND (msg.author=$1 OR msg.recipient=$1) ORDER BY msg.created_at DESC`
