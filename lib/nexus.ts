import { createHash, randomUUID } from 'node:crypto'
import { audit, field, notify, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { auraEnabled, ownAura, reserveAura, resolveAura, transferAura } from './aura'
import { available, economyTest, personalAccount, post } from './economy-ledger'
import { accountLegalStatus } from './legal-access'
import { decideDeath } from './aura-death'
import { damage, nexusEnabled, nexusHealthEnabled, NEXUS, shieldWindow, stasisMinute } from './nexus-rules'
import {businessEnabled} from './comptoirs-business-rules'

export const nexusPath='/personnage?onglet=nexus'
export const nexusOffice='/regie/nexus-v1'
const uuidPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const uuid=(v:string|undefined)=>{requireThat(v&&uuidPattern.test(v),'nexus-ref','Référence invalide.');return v.toLowerCase()}
const units=(v:string|undefined,max=1000000)=>{const n=Number(v);requireThat(v&&/^\d+$/.test(v)&&Number.isSafeInteger(n)&&n>=1&&n<=max,'nexus-montant','Indiquez un montant entier positif valide.');return n}
const asDate=(n:number)=>new Date(n)
const millis=(d:Date|string|null)=>d?new Date(d).getTime():0
const now=async(db:Db)=>new Date((await one(db,'SELECT clock_timestamp() AS instant'))!.instant).getTime()
const reservation=(id:string)=>'nexus/service/'+id
const enabled=async(db:Db)=>requireThat(nexusEnabled()&&await economyTest(db)&&await auraEnabled(db),'nexus-ferme','Le nouveau Nexus est en préparation.')
export const nexusQrEnabled=()=>process.env.OUTRECIEL_NEXUS_QR==='1'
const healthEnabled=async(db:Db)=>requireThat(nexusHealthEnabled()&&await economyTest(db)&&await auraEnabled(db),'nexus-ferme','La santé ordinaire n’est pas encore ouverte.')

export async function nexusPerson(db:Db,account:string) {
  return one(db,"SELECT p.id,p.account,p.sheet->>'nom' name,p.house,p.profession,p.skills,p.published FROM people p JOIN accounts a ON a.id=p.account WHERE p.account=$1 AND p.state='actif' AND a.verified AND NOT a.suspended",[account])
}
async function personById(db:Db,id:string) {
  const p=await one(db,"SELECT p.id,p.account,p.sheet->>'nom' name,p.house,p.profession,p.skills,p.published FROM people p JOIN accounts a ON a.id=p.account WHERE p.id=$1 AND p.state='actif' AND a.verified AND NOT a.suspended",[id])
  requireThat(p&&await accountLegalStatus(db,p.account)==='admis','nexus-personnage','Ce personnage ne peut pas participer.')
  await ownAura(db,{id:p.account,elevated:false},p.id)
  return p
}
export async function vital(db:Db,person:string) {
  await db.query('INSERT INTO nexus_vitals(person) VALUES($1) ON CONFLICT DO NOTHING',[person])
  return (await one(db,'SELECT * FROM nexus_vitals WHERE person=$1',[person]))!
}
const stasis=async(db:Db,id:string)=>one(db,"SELECT * FROM nexus_stases WHERE person=$1 AND state IN ('active','expired')",[id])
export async function gearFor(db:Db,person:string) {
  return rows(db,"SELECT g.*,p.owner,m.name,m.rarity FROM nexus_gear g JOIN possessions p ON p.id=g.possession JOIN possession_model_versions m ON (p.model,p.model_version)=(m.model,m.version) WHERE p.owner=$1 AND p.status='active' AND p.identified AND NOT EXISTS(SELECT 1 FROM possession_reservations r WHERE r.item=p.id AND r.state='active') ORDER BY m.name,g.possession",[person])
}
async function ordinaryShieldAllowed(db:Db,person:string){
  return await noble(db,person)&&!await one(db,"SELECT 1 FROM pro_communions WHERE knight=$1 AND state='active' LIMIT 1",[person])
}
async function noble(db:Db,person:string) {
  return !!await one(db,"SELECT 1 FROM nobility_recognitions WHERE person=$1 AND status='ACTIVE' LIMIT 1",[person])
}
async function resolveService(db:Db,id:string,state:string) {
  await db.query("UPDATE aura_reservations SET state='released',resolved_at=statement_timestamp() WHERE reference=$1 AND state='reserved'",[reservation(id)])
  await db.query("UPDATE nexus_services SET state=$2 WHERE id=$1 AND state IN ('proposed','accepted')",[id,state])
}
export async function settleNexus(db:Db,at?:number) {
  if(!nexusHealthEnabled()||!await economyTest(db)||!await auraEnabled(db))return 0
  const t=at??await now(db)
  const incidents=await rows(db,"SELECT s.*,p.account,p.state AS person_state FROM nexus_stases s JOIN people p ON p.id=s.person WHERE s.state IN ('active','expired') ORDER BY s.id FOR UPDATE OF s")
  let count=0
  for(const s of incidents) {
    if(s.person_state!=='actif'){
      await db.query("UPDATE nexus_stases SET state='dead',resolved_at=$2 WHERE id=$1",[s.id,asDate(t)])
      continue
    }
    if(s.state==='expired')continue
    let minute=Number(s.minutes),burned=Number(s.burned),next=millis(s.next_at),state='active'
    while(next<=t) {
      const balance=await one(db,"SELECT available FROM eco_positions WHERE owner=$1 AND resource='I' AND fief IS NULL",[personalAccount(s.person)])
      const result=stasisMinute(minute,Number(balance?.available??0))
      if(result==='expire'){state='expired';break}
      if(result==='burn'){
        await post(db,{id:'nexus/stase/'+s.id+'/'+minute,cycle:null,kind:'nexus-stase',label:'Sacrifice au Souffle',detail:{incident:s.id,person:s.person,minute}},[{asset:'I',units:1,from:personalAccount(s.person),to:'puits:aura'}])
        burned++
      }
      minute++;next=millis(s.began_at)+minute*NEXUS.minute;count++
    }
    if(minute!==s.minutes||state!==s.state){
      await db.query('UPDATE nexus_stases SET minutes=$2,burned=$3,next_at=$4,state=$5 WHERE id=$1',[s.id,minute,burned,asDate(next),state])
      if(state==='expired'&&s.account){
        await notify(db,s.account,'La stase de votre personnage est échue. La Régie doit statuer sur le décès.')
        await audit(db,null,'nexus-stase-echue',s.person,s.id)
      }
    }
  }
  for(const s of await rows(db,"SELECT s.id FROM nexus_services s JOIN people p ON p.id=s.provider JOIN people q ON q.id=s.patient WHERE s.state IN ('proposed','accepted') AND (s.expires_at<=$1 OR p.state<>'actif' OR q.state<>'actif' OR EXISTS(SELECT 1 FROM nexus_stases n WHERE n.person=s.patient AND n.state='expired'))",[asDate(t)])) await resolveService(db,s.id,'expired')
  await db.query("UPDATE nexus_payment_requests SET state='expired' WHERE state='pending' AND expires_at<=$1",[asDate(t)])
  // Preserve natural expiration timestamps for the visual/audio countdown; revoke early if eligibility is lost.
  await db.query("UPDATE nexus_gear g SET active_until=NULL FROM possessions p JOIN people c ON c.id=p.owner WHERE g.possession=p.id AND g.active_until>$1 AND (p.status<>'active' OR NOT p.identified OR c.state<>'actif' OR NOT EXISTS(SELECT 1 FROM nobility_recognitions n WHERE n.person=p.owner AND n.status='ACTIVE') OR EXISTS(SELECT 1 FROM pro_communions co WHERE co.knight=p.owner AND co.state='active') OR EXISTS(SELECT 1 FROM nexus_vitals v WHERE v.person=p.owner AND v.hp=0) OR EXISTS(SELECT 1 FROM possession_reservations r WHERE r.item=p.id AND r.state='active'))",[asDate(t)])
  return count
}
// Run before any existing player action, so later transfers cannot retroactively extend an expired minute.
export async function nexusBeforeAction(db:Db,a:Actor,action:string) {
  if(!nexusHealthEnabled()||!await economyTest(db)||!await auraEnabled(db))return
  await settleNexus(db)
  if(['nexus-v1','aura-deces','lu','precepteur'].includes(action)||await one(db,"SELECT 1 FROM mandates WHERE account=$1 AND role='régie' AND scope='' AND $2",[a.id,a.elevated]))return
  const p=await nexusPerson(db,a.id)
  if(!p)return
  const v=await one(db,'SELECT hp FROM nexus_vitals WHERE person=$1',[p.id])
  requireThat(!v||v.hp>0,'nexus-hors-combat','Votre personnage est hors combat. Utilisez son Nexus pour les secours ou contactez la Régie.')
}
async function requireConscious(db:Db,id:string) {
  const v=await vital(db,id)
  requireThat(v.hp>0&&!await stasis(db,id),'nexus-hors-combat','Le personnage est hors combat.')
  return v
}
async function targetByToken(db:Db,actor:string,token:string) {
  const v=await one(db,'SELECT person FROM nexus_vitals WHERE qr_token=$1',[uuid(token)])
  requireThat(v,'nexus-qr','Ce QR est inconnu ou a été révoqué.')
  const p=await personById(db,v.person)
  requireThat(!await one(db,'SELECT 1 FROM social_blocks WHERE (owner=$1 AND contact=$2) OR (owner=$2 AND contact=$1)',[actor,p.account]),'nexus-acces','Interaction indisponible.')
  return p
}
export async function nexusTarget(db:Db,a:Actor,token:string) {
  if(!uuidPattern.test(token))return null
  const v=await one(db,"SELECT p.id,p.sheet->>'nom' name,p.house,p.published,p.sheet->>'portrait' portrait,h.name AS house_name,v.qr_token FROM nexus_vitals v JOIN people p ON p.id=v.person JOIN accounts a ON a.id=p.account LEFT JOIN houses h ON h.id=p.house WHERE v.qr_token=$1 AND p.state='actif' AND a.verified AND NOT a.suspended AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$2 AND b.contact=p.account) OR (b.contact=$2 AND b.owner=p.account))",[token,a.id])
  return v??null
}
async function transfer(db:Db,a:Actor,from:string,to:string,asset:string,amount:number,ref:string,memo:string) {
  requireThat(from!==to&&['I','C'].includes(asset),'nexus-transfert','Choisissez un autre personnage et une devise valide.')
  await requireConscious(db,from)
  const target=await personById(db,to)
  const recipient=await vital(db,to),incident=await stasis(db,to)
  requireThat(incident?.state!=='expired'&&(recipient.hp>0||(asset==='I'&&incident?.state==='active')),'nexus-transfert','Le destinataire ne peut pas recevoir ce transfert.')
  requireThat(!await one(db,'SELECT 1 FROM social_blocks WHERE (owner=$1 AND contact=$2) OR (owner=$2 AND contact=$1)',[a.id,target.account]),'nexus-acces','Interaction indisponible.')
  if(asset==='I')await transferAura(db,a,from,to,amount,'nexus/'+ref)
  else {
    await ownAura(db,a,from)
    requireThat(await available(db,personalAccount(from),'C')>=amount,'nexus-solde','Crédits disponibles insuffisants.')
    await post(db,{id:'nexus/credits/'+ref,cycle:null,kind:'nexus-virement',label:'Virement personnel',actor:a.id,detail:{from,to,amount,memo}},[{asset:'C',units:amount,from:personalAccount(from),to:personalAccount(to)}])
  }
  const label=amount+' '+(asset==='I'?'Aura':'crédits')
  await notify(db,a.id,'Transfert Nexus effectué : '+label+(memo?' · '+memo:''))
  await notify(db,target.account,'Transfert Nexus reçu : '+label+(memo?' · '+memo:''))
}
const missionSql="SELECT m.id,m.proposal,m.guest,m.referee,m.state,m.consent,m.until_at,m.official,e.state AS event_state,e.ends_at,e.paused,n.lethal,n.explanation FROM gn_missions m JOIN gn_events e ON e.event=m.event LEFT JOIN nexus_mission_policies n ON n.mission=m.id"
async function mission(db:Db,id:string,account:string,t:number) {
  const m=await one(db,missionSql+' WHERE m.id=$1',[id])
  requireThat(m&&m.guest===account&&m.state==='ouverte'&&m.consent&&m.official&&m.event_state==='publié'&&!m.paused&&millis(m.ends_at)>t&&(!m.until_at||millis(m.until_at)>t)&&m.lethal!==null,'nexus-mission','Aucune mission d’aventure habilitée et ouverte ne correspond.')
  return m
}
async function action(db:Db,a:Actor,f:Fields,t:number,id:string) {
  const op=f.operation
  if(['autoriser-mission','qualifier-objet','corriger','deces'].includes(op)) {
    await permit(db,a,'régie')
    if(op==='autoriser-mission'){
      const m=await one(db,missionSql+' WHERE m.id=$1',[uuid(f.mission)])
      requireThat(m&&m.official&&['prévalidée','ouverte'].includes(m.state)&&m.event_state==='publié'&&!m.paused&&millis(m.ends_at)>t,'nexus-mission','Choisissez une mission prévalidée ou ouverte.')
      requireThat(['oui','non'].includes(f.mortelle),'nexus-mission','Précisez le risque mortel.')
      const explanation=field(f,'motif',1000);requireThat(explanation.length>=10,'nexus-motif','Motif de 10 caractères au minimum.')
      // Consentements immuables: a policy cannot be replaced after a participant has accepted it.
      requireThat(!await one(db,'SELECT 1 FROM nexus_mission_consents WHERE mission=$1',[m.id]),'nexus-mission','Cette politique a déjà été acceptée.')
      await db.query("INSERT INTO nexus_mission_policies(mission,lethal,explanation,registrar) VALUES($1,$2,$3,$4) ON CONFLICT(mission) DO UPDATE SET lethal=excluded.lethal,explanation=excluded.explanation,registrar=excluded.registrar",[m.id,f.mortelle==='oui',explanation,a.id])
      await audit(db,a.id,'nexus-mission',m.id,explanation);return
    }
    if(op==='qualifier-objet'){
      const item=await one(db,"SELECT p.id,p.owner FROM possessions p JOIN possession_model_versions m ON (p.model,p.model_version)=(m.model,m.version) WHERE p.id=$1 AND p.status='active' AND p.identified AND NOT p.stackable AND m.category='equipement' AND m.legal_status<>'interdit'",[uuid(f.objet)])
      requireThat(item&&['armure','bouclier'].includes(f.type),'nexus-objet','Sélectionnez un équipement individuel reconnu.')
      const reason=field(f,'motif',1000);requireThat(reason.length>=10,'nexus-motif','Motif de 10 caractères au minimum.')
      const existing=await one(db,'SELECT kind FROM nexus_gear WHERE possession=$1',[item.id])
      requireThat(!businessEnabled()||f.type!=='bouclier'||existing?.kind==='bouclier','nexus-anneau','Utilisez le registre exceptionnel des anneaux V6.0 pour tout nouveau champ.')
      requireThat(!existing||existing.kind===f.type,'nexus-objet','Cet équipement possède déjà une autre qualification.')
      await db.query('INSERT INTO nexus_gear(possession,kind) VALUES($1,$2) ON CONFLICT DO NOTHING',[item.id,f.type])
      await audit(db,a.id,'nexus-qualifier-objet',item.id,reason);return
    }
    const p=await personById(db,uuid(f.personne)),v=await vital(db,p.id),s=await stasis(db,p.id),reason=field(f,'motif',1000)
    requireThat(reason.length>=10,'nexus-motif','Motif de 10 caractères au minimum.')
    if(op==='deces'){
      requireThat(s?.state==='expired'&&v.hp===0,'nexus-deces','La stase doit être échue.')
      let request=await one(db,"SELECT id FROM aura_death_requests WHERE person=$1 AND state='requested'",[p.id])
      if(!request)request=await one(db,"INSERT INTO aura_death_requests(person,requester,note) VALUES($1,$2,$3) RETURNING id",[p.id,p.account,'Constat de stase échue : '+s.id])
      await decideDeath(db,a,request!.id,'recognized',reason)
      await db.query("UPDATE nexus_stases SET state='dead',resolved_at=$2 WHERE id=$1",[s.id,asDate(t)])
    }else{
      const hp=Number(f.pv);requireThat(/^[1-3]$/.test(f.pv)&&hp>=1&&hp<=NEXUS.hp,'nexus-pv','Correction de 1 à 3 PV.')
      await db.query('UPDATE nexus_vitals SET hp=$2,stabilized=false,revision=revision+1 WHERE person=$1',[p.id,hp])
      if(s)await db.query("UPDATE nexus_stases SET state='corrected',resolved_at=$2 WHERE id=$1",[s.id,asDate(t)])
      await audit(db,a.id,'nexus-correction',p.id,'PV '+v.hp+' -> '+hp+' · '+reason)
    }
    return
  }
  const p=await nexusPerson(db,a.id);requireThat(p,'nexus-personnage','Un personnage actif est nécessaire.')
  await ownAura(db,a,p.id)
  const v=await vital(db,p.id)
  if(op==='renouveler-qr'){await requireConscious(db,p.id);await db.query('UPDATE nexus_vitals SET qr_token=gen_random_uuid() WHERE person=$1',[p.id]);return}
  if(op==='declarer-blessure'){
    await requireConscious(db,p.id)
    requireThat(f.confirmation==='oui','nexus-consentement','Confirmez les PV restants de votre personnage.')
    requireThat(/^[0-3]$/.test(f.pv||'')&&/^[1-9][0-9]*$/.test(f.revision||'')&&Number(f.revision)===Number(v.revision),'nexus-revision','Votre état a changé. Rechargez votre fiche.')
    const hp=Number(f.pv)
    requireThat(hp<Number(v.hp),'nexus-pv','Cette commande permet uniquement de retirer des PV. Un soin est nécessaire pour en récupérer.')
    // A consented adventure uses the existing damage/armour/arbitration procedure.
    // In particular a player cannot escape a lethal mission by using this nonlethal control.
    const active=await one(db,missionSql+" JOIN nexus_mission_consents c ON c.mission=m.id AND c.person=$3 WHERE m.guest=$1 AND m.state='ouverte' AND m.consent AND m.official IS NOT NULL AND e.state='publié' AND NOT e.paused AND e.ends_at>$2 AND (m.until_at IS NULL OR m.until_at>$2) AND n.mission IS NOT NULL LIMIT 1",[a.id,asDate(t),p.id])
    requireThat(!active,'nexus-mission','Utilisez la déclaration des dégâts de votre mission d’aventure habilitée.')
    await db.query('UPDATE nexus_vitals SET hp=$2,stabilized=false,revision=revision+1 WHERE person=$1',[p.id,hp])
    if(hp===0)await db.query("UPDATE nexus_gear g SET active_until=NULL FROM possessions i WHERE g.possession=i.id AND i.owner=$1",[p.id])
    await audit(db,a.id,'nexus-blessure-declaree',p.id,v.hp+' -> '+hp+' PV · blessure ordinaire non mortelle')
    return
  }
  if(op==='consentir-mission'){
    await requireConscious(db,p.id)
    const m=await mission(db,uuid(f.mission),p.account,t)
    requireThat(f.confirmation==='oui','nexus-consentement','Confirmez les conséquences de la mission.')
    await db.query('INSERT INTO nexus_mission_consents(mission,person) VALUES($1,$2) ON CONFLICT DO NOTHING',[m.id,p.id]);return
  }
  if(op==='degats'){
    await requireConscious(db,p.id)
    const m=await mission(db,uuid(f.mission),p.account,t)
    requireThat(await one(db,'SELECT 1 FROM nexus_mission_consents WHERE mission=$1 AND person=$2',[m.id,p.id])&&f.confirmation==='oui','nexus-consentement','Acceptez les règles de la mission et confirmez les dégâts validés.')
    const gear=(await gearFor(db,p.id)).find(g=>g.possession===v.armour&&g.kind==='armure')
    const result=damage(v.hp,gear?.integrity??0,units(f.quantite,4))
    if(gear)await db.query('UPDATE nexus_gear SET integrity=$2 WHERE possession=$1',[gear.possession,result.armour])
    await db.query('UPDATE nexus_vitals SET hp=$2,stabilized=false,revision=revision+1 WHERE person=$1',[p.id,result.hp])
    if(result.hp===0){
      await db.query('UPDATE nexus_gear g SET active_until=NULL FROM possessions i WHERE g.possession=i.id AND i.owner=$1',[p.id])
      if(m.lethal){await db.query('INSERT INTO nexus_stases(id,person,mission,began_at,next_at) VALUES($1,$2,$3,$4,$4)',[id,p.id,m.id,asDate(t)]);await settleNexus(db,t)}
    }
    await audit(db,a.id,'nexus-degats',p.id,'mission '+m.id+' · '+v.hp+' -> '+result.hp+' PV');return
  }
  if(['equiper','retirer-armure','activer-bouclier','arreter-bouclier'].includes(op)){
    if(op!=='arreter-bouclier')await requireConscious(db,p.id)
    if(op==='retirer-armure'){await db.query('UPDATE nexus_vitals SET armour=NULL,revision=revision+1 WHERE person=$1',[p.id]);return}
    const gear=(await gearFor(db,p.id)).find(g=>g.possession===uuid(f.objet))
    requireThat(gear,'nexus-objet','Cet équipement ne vous est plus accessible.')
    if(op==='equiper'){
      requireThat(gear.kind==='armure','nexus-objet','Choisissez une armure conventionnelle.')
      await db.query('UPDATE nexus_vitals SET armour=$2,revision=revision+1 WHERE person=$1',[p.id,gear.possession]);return
    }
    requireThat(gear.kind==='bouclier','nexus-bouclier','Choisissez un bouclier nobiliaire.')
    if(op==='arreter-bouclier'){await db.query('UPDATE nexus_gear SET active_until=NULL WHERE possession=$1',[gear.possession]);return}
    requireThat(await ordinaryShieldAllowed(db,p.id)&&millis(v.shield_lock_until)<=t&&millis(gear.cooldown_until)<=t,'nexus-bouclier','Bouclier indisponible ou en recharge.')
    // The sacred field remains governed by its independent ritual. No additional armour is granted.
    const window=shieldWindow(t)
    await db.query('UPDATE nexus_gear SET active_until=$2,cooldown_until=$3 WHERE possession=$1',[gear.possession,asDate(window.activeUntil),asDate(window.cooldownUntil)])
    await db.query('UPDATE nexus_vitals SET shield_lock_until=$2 WHERE person=$1',[p.id,asDate(window.cooldownUntil)])
    await audit(db,a.id,'nexus-bouclier',gear.possession,'Activation pour cinq minutes.');return
  }
  if(op==='virement'||op==='demande-paiement'){
    await requireConscious(db,p.id)
    const target=await targetByToken(db,a.id,f.cible)
    requireThat(target.id!==p.id&&['I','C'].includes(f.devise)&&f.confirmation==='oui','nexus-paiement','Confirmez le montant et le destinataire.')
    const amount=units(f.quantite),memo=field(f,'motif',200,false)
    if(op==='virement')await transfer(db,a,p.id,target.id,f.devise,amount,id,memo)
    else {
      await requireConscious(db,target.id)
      await db.query('INSERT INTO nexus_payment_requests(id,requester,payer,asset,units,memo,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,p.id,target.id,f.devise,amount,memo,asDate(t+NEXUS.requestLifetime)])
      await notify(db,target.account,'Une demande de paiement vous attend dans Mon Nexus.')
    }
    return
  }
  if(['payer','refuser-paiement','annuler-paiement'].includes(op)){
    const r=await one(db,"SELECT * FROM nexus_payment_requests WHERE id=$1 AND state='pending' AND expires_at>$2",[uuid(f.demande),asDate(t)])
    requireThat(r&&(op==='annuler-paiement'?r.requester===p.id:r.payer===p.id),'nexus-paiement','Demande indisponible.')
    if(op==='payer'){requireThat(f.confirmation==='oui','nexus-paiement','Confirmez le paiement.');await transfer(db,a,p.id,r.requester,r.asset,r.units,'demande/'+r.id,r.memo)}
    await db.query('UPDATE nexus_payment_requests SET state=$2 WHERE id=$1',[r.id,op==='payer'?'paid':op==='refuser-paiement'?'refused':'cancelled']);return
  }
  if(op==='proposer-service'){
    await requireConscious(db,p.id)
    const target=await targetByToken(db,a.id,f.cible),tv=await vital(db,target.id),s=await stasis(db,target.id)
    requireThat(s?.state!=='expired','nexus-soin','La stase est échue.')
    const kind=f.type
    requireThat(['stabiliser','soigner','reparer'].includes(kind),'nexus-service','Intervention inconnue.')
    const skill=kind==='stabiliser'?'PREMIERS_SOINS':kind==='soigner'?'MEDECINE':'ATELIER'
    requireThat(p.skills.includes(skill),'nexus-competence','Vous ne disposez pas de cette compétence.')
    const n=kind==='soigner'?units(f.quantite,3):1
    let gear:string|null=null
    if(kind==='stabiliser')requireThat(tv.hp===0&&!tv.stabilized&&p.id!==target.id,'nexus-soin','La stabilisation ne correspond pas à cet état.')
    else if(kind==='soigner')requireThat(tv.hp+n<=NEXUS.hp&&(tv.hp>0||tv.stabilized&&n===1)&&!(p.id===target.id&&tv.hp===0),'nexus-soin','Ce nombre de PV ne peut pas être restauré.')
    else {
      requireThat(tv.hp>0,'nexus-reparation','Le personnage est hors combat.')
      const item=(await gearFor(db,target.id)).find(g=>g.possession===(f.objet?uuid(f.objet):tv.armour)&&g.kind==='armure'&&g.integrity===0)
      requireThat(item,'nexus-reparation','Armure endommagée indisponible.');gear=item.possession
    }
    const cost=kind==='stabiliser'?0:n
    if(cost)await reserveAura(db,a,p.id,cost,'nexus-'+kind,reservation(id))
    await db.query("INSERT INTO nexus_services(id,provider,patient,kind,units,cost,gear,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[id,p.id,target.id,kind,n,cost,gear,asDate(t+NEXUS.requestLifetime)])
    await notify(db,target.account,'Une intervention de '+kind+' vous est proposée dans Mon Nexus.');return
  }
  if(['accepter-service','achever-service','refuser-service','annuler-service'].includes(op)){
    const r=await one(db,"SELECT * FROM nexus_services WHERE id=$1 AND state IN ('proposed','accepted') AND expires_at>$2",[uuid(f.demande),asDate(t)])
    requireThat(r&&(op==='annuler-service'?r.provider===p.id:r.patient===p.id),'nexus-service','Intervention indisponible.')
    if(op==='refuser-service'||op==='annuler-service'){await resolveService(db,r.id,op==='refuser-service'?'refused':'cancelled');return}
    requireThat(f.confirmation==='oui','nexus-consentement','Confirmez votre consentement à la scène.')
    const provider=await personById(db,r.provider)
    await requireConscious(db,provider.id)
    const skill=r.kind==='stabiliser'?'PREMIERS_SOINS':r.kind==='soigner'?'MEDECINE':'ATELIER'
    requireThat(provider.skills.includes(skill)&&!(await stasis(db,p.id))?.state?.includes('expired'),'nexus-service','Intervention devenue indisponible.')
    if(op==='accepter-service'){
      requireThat(r.state==='proposed','nexus-service','Intervention déjà acceptée.')
      const duration=r.kind==='stabiliser'?NEXUS.firstAid:r.kind==='soigner'?NEXUS.healPerHp*r.units:NEXUS.repair
      await db.query("UPDATE nexus_services SET state='accepted',ready_at=$2 WHERE id=$1",[r.id,asDate(t+duration)]);return
    }
    requireThat(r.state==='accepted'&&millis(r.ready_at)<=t,'nexus-service','La durée de la scène n’est pas achevée.')
    const tv=await vital(db,p.id),s=await stasis(db,p.id)
    if(r.kind==='stabiliser'){
      requireThat(tv.hp===0&&!tv.stabilized,'nexus-soin','État modifié.')
      await db.query('UPDATE nexus_vitals SET stabilized=true,revision=revision+1 WHERE person=$1',[p.id])
    }else if(r.kind==='soigner'){
      requireThat(tv.hp+r.units<=NEXUS.hp&&(tv.hp>0||tv.stabilized&&r.units===1)&&s?.state!=='expired','nexus-soin','État modifié : annulez et reproposez le soin.')
      await db.query('UPDATE nexus_vitals SET hp=hp+$2,stabilized=false,revision=revision+1 WHERE person=$1',[p.id,r.units])
      if(s)await db.query("UPDATE nexus_stases SET state='saved',resolved_at=$2 WHERE id=$1",[s.id,asDate(t)])
    }else {
      requireThat(tv.hp>0&&(await gearFor(db,p.id)).some(g=>g.possession===r.gear&&g.kind==='armure'&&g.integrity===0),'nexus-reparation','L’armure n’est plus réparable dans cette intervention.')
      await db.query('UPDATE nexus_gear SET integrity=1 WHERE possession=$1',[r.gear])
    }
    if(r.cost)await resolveAura(db,{id:provider.account,elevated:false},provider.id,reservation(r.id),'committed')
    await db.query("UPDATE nexus_services SET state='done' WHERE id=$1",[r.id])
    await audit(db,a.id,'nexus-service-acheve',r.id,r.kind+' · '+r.units)
    await notify(db,provider.account,'Intervention Nexus confirmée par le bénéficiaire.');return
  }
  requireThat(false,'nexus-action','Action inconnue.')
}
export async function nexusAction(db:Db,a:Actor,f:Fields) {
  const qrOperation=f.operation==='virement'||f.operation==='renouveler-qr'
  if(qrOperation&&nexusQrEnabled()){
    requireThat(await economyTest(db),'nexus-ferme','Les virements par QR code sont en préparation.')
  }else if(['declarer-blessure','corriger'].includes(f.operation)||(f.operation==='proposer-service'&&['stabiliser','soigner'].includes(f.type))){
    await healthEnabled(db)
  }else if(['accepter-service','achever-service','refuser-service','annuler-service'].includes(f.operation)){
    const service=await one(db,'SELECT kind FROM nexus_services WHERE id=$1',[uuid(f.demande)])
    if(service&&['stabiliser','soigner'].includes(service.kind))await healthEnabled(db)
    else await enabled(db)
  }else await enabled(db)
  const id=uuid(f.reference),fingerprint=createHash('sha256').update(JSON.stringify(Object.entries(f).filter(([k])=>k!=='retour').sort(([x],[y])=>x.localeCompare(y)))).digest('hex')
  const prior=await one(db,'SELECT actor,fingerprint FROM nexus_receipts WHERE id=$1',[id])
  requireThat(!prior||prior.actor===a.id&&prior.fingerprint===fingerprint,'nexus-reference','Référence déjà utilisée.')
  if(prior)return
  const t=await now(db)
  await settleNexus(db,t)
  await action(db,a,f,t,id)
  await db.query('INSERT INTO nexus_receipts(id,actor,fingerprint) VALUES($1,$2,$3)',[id,a.id,fingerprint])
}
export async function nexusQrDesk(db:Db,a:Actor,person:string) {
  requireThat(nexusQrEnabled()&&await economyTest(db),'nexus-ferme','Les virements par QR code sont en préparation.')
  await ownAura(db,a,person)
  return vital(db,person)
}

export async function nexusDesk(db:Db,a:Actor,person:string) {
  await enabled(db)
  return nexusOverview(db,a,person)
}
// The character sheet is independent of the action switches. Never open a
// lethal mission, payment or shield action merely because its data is visible.
export async function nexusOverview(db:Db,a:Actor,person:string) {
  requireThat(await economyTest(db),'nexus-ferme','Le registre du personnage n’est pas ouvert dans cette campagne.')
  await ownAura(db,a,person)
  const t=await now(db)
  await settleNexus(db,t)
  const v=await vital(db,person)
  const [incident,gear,hasNobility,missions,services,payments]=await Promise.all([
    stasis(db,person),gearFor(db,person),ordinaryShieldAllowed(db,person),
    rows(db,missionSql+" WHERE m.guest=$1 AND m.state='ouverte' AND m.consent AND m.official IS NOT NULL AND e.state='publié' AND NOT e.paused AND e.ends_at>$2 AND (m.until_at IS NULL OR m.until_at>$2) AND n.mission IS NOT NULL",[a.id,asDate(t)]),
    rows(db,"SELECT s.*,p.sheet->>'nom' provider_name,q.sheet->>'nom' patient_name FROM nexus_services s JOIN people p ON p.id=s.provider JOIN people q ON q.id=s.patient WHERE s.provider=$1 OR s.patient=$1 ORDER BY s.created_at DESC LIMIT 50",[person]),
    rows(db,"SELECT r.*,p.sheet->>'nom' requester_name,q.sheet->>'nom' payer_name FROM nexus_payment_requests r JOIN people p ON p.id=r.requester JOIN people q ON q.id=r.payer WHERE r.requester=$1 OR r.payer=$1 ORDER BY r.created_at DESC LIMIT 50",[person])
  ])
  const consents=await rows(db,'SELECT mission FROM nexus_mission_consents WHERE person=$1',[person])
  return {v,incident,gear,hasNobility,missions,services,payments,consents,now:t}
}
export async function nexusOfficeDesk(db:Db,a:Actor) {
  await permit(db,a,'régie');await healthEnabled(db);await settleNexus(db)
  return {
    vitals:await rows(db,"SELECT v.*,p.sheet->>'nom' name,s.state AS stasis,s.burned,s.next_at FROM nexus_vitals v JOIN people p ON p.id=v.person LEFT JOIN nexus_stases s ON s.person=v.person AND s.state IN ('active','expired') WHERE p.state='actif' ORDER BY name"),
    gear:await rows(db,"SELECT p.id,m.name,c.sheet->>'nom' owner,g.kind FROM possessions p JOIN possession_model_versions m ON (p.model,p.model_version)=(m.model,m.version) JOIN people c ON c.id=p.owner LEFT JOIN nexus_gear g ON g.possession=p.id WHERE p.status='active' AND p.identified AND NOT p.stackable AND m.category='equipement' ORDER BY m.name"),
    missions:await rows(db,missionSql+" WHERE m.official IS NOT NULL AND m.state IN ('prévalidée','ouverte') AND e.state='publié' ORDER BY m.id")
  }
}
