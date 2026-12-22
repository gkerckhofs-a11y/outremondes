import {changedRecruitmentSite,recruitmentSite,saveRecruitment} from './war-recruitment'
import { randomUUID } from 'node:crypto'
import { recordOfficialDuty } from './official-duty'
import { dockProjectBlock } from './war-orbit'
import { cohortsEnabled, isLord } from './war-command'
import { facilityBlock } from './professional-sciences'
import { militaryProjectBlock } from './war-cycle'
import { publicWorlds } from './atlas'
import { notify, audit, field, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { activeMember, authority, available, houseAccount, onDuty, openForOrders, post, recorded, storage, type JournalEntry } from './economy-ledger'
import { names, materials, projectCosts, relief, type Material } from './economy-rules'

export function requestId(f: Fields) {
  requireThat(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(f.id || ''), 'référence', 'Rechargez le formulaire.')
  return f.id
}
export function integer(raw: string, max = 2147483647) {
  const n = Number(raw)
  requireThat(/^\d+$/.test(raw) && Number.isSafeInteger(n) && n > 0 && n <= max, 'montant', 'Choisissez un entier positif dans la limite indiquée.')
  return n
}
async function control(db: Db, house: string, fief: string) {
  return one(db, 'SELECT 1 FROM fiefs WHERE id=$1 AND holder=$2 AND controller=$2', [fief, house])
}
export async function reliefUsed(db: Db, house: string, cycle: number) {
  const used = { V: 0, A: 0 }
  for (const r of await rows(db, `SELECT detail->>'asset' asset,sum((detail->>'units')::int)::int n FROM eco_operations
    WHERE kind='secours' AND cycle=$1 AND detail->>'house'=$2 GROUP BY detail->>'asset'`, [cycle, house])) used[r.asset as 'V' | 'A'] = r.n
  return used
}
export async function projectBlock(db: Db, house: string, fief: string, cycle: number, task: string, building: string, ownId?: string) {
  if (!await control(db, house, fief)) return 'Le titre et le contrôle de ce fief sont requis.'
  if (['légion','escadre'].includes(task) && await one(db,'SELECT 1 FROM war_blockades WHERE cycle=$1 AND fief=$2 AND house<>$3',[cycle,fief,house])) return 'Un blocus empêche le renfort de ce fief.'
  const mode = await one(db, 'SELECT mode FROM eco_modes WHERE house=$1 AND cycle=$2', [house, cycle])
  const existing = await one(db, 'SELECT * FROM eco_buildings WHERE fief=$1 AND kind=$2', [fief, building])
  if (task === 'réparer') {
    if (!existing?.damaged || existing.active_from > cycle) return 'Choisissez un ouvrage reconnu et endommagé.'
  } else if (task === 'établissement') {
    if (!ownId) return 'Les trois accords de l’établissement sont nécessaires.'
    const reason=await facilityBlock(db,ownId,cycle)
    if(reason)return reason
  } else if (task === 'chantier naval' || task === 'escadre') {
    if (building !== task) return 'Modèle orbital inconnu.'
    const reason = await dockProjectBlock(db,house,fief,cycle,task,ownId)
    if(reason) return reason
  } else if (task === 'légion' || task === 'fortification') {
    const reason = await militaryProjectBlock(db,house,fief,cycle,task,building,ownId)
    if (reason) return reason
  } else {
    if (task !== 'entrepôt' || building !== 'entrepôt') return 'Modèle de projet inconnu.'
    if (mode?.mode !== 'Expansion') return 'La construction d’un entrepôt requiert le mode Expansion.'
    if (existing) return 'Ce fief possède déjà un entrepôt.'
  }
  const last = await one(db, `SELECT detail->>'paid' AS paid FROM eco_operations
    WHERE kind='charge-stérile' AND detail->>'fief'=$1 AND cycle=$2 ORDER BY id LIMIT 1`, [fief, cycle - 1])
  if (last?.paid === 'false') return 'La charge administrative du cycle précédent est impayée.'
  return ''
}
export async function recruitmentSlot(db:Db,fief:string,cycle:number,task:string){
  const module=await one(db,'SELECT parameters FROM individual_cycle_modules WHERE cycle=$1 AND module=$2',[cycle,task==='escadre'?'orbite':'cohortes'])
  const limit=Number(module?.parameters.renforts??2)
  return one<{slot:number;free:number}>(db,`SELECT slot,count(*) OVER()::int free FROM generate_series(1,$4::int) slot WHERE NOT EXISTS(
    SELECT FROM eco_projects WHERE fief=$1 AND cycle=$2 AND task=$3 AND recruit_slot=slot AND state IN ('préparé','exécuté')
  ) ORDER BY slot LIMIT 1`,[fief,cycle,task,limit])
}

export async function supplyOrProject(db: Db, a: Actor, f: Fields, decode?:()=>Promise<Buffer>) {
  const cycle = await openForOrders(db, integer(f.cycle))
  const { member, owner } = await onDuty(db, a, true)
  const id = requestId(f), house = member.house, fief = field(f, 'fief', 160)
  requireThat(await control(db, house, fief), 'contrôle', 'Choisissez un fief titré et contrôlé par votre Maison.')
  if (f.operation === 'secours') {
    const asset = f.matière
    requireThat(asset === 'V' || asset === 'A', 'secours', 'Le secours fournit des vivres et des alliages.')
    const units = integer(f.quantité, relief.limit), cost = relief.unitPrice * units
    const entry: JournalEntry = { id: 'secours/' + id, cycle, kind: 'secours', label: 'Marché impérial de secours', actor: a.id, detail: { house, fief, asset, units, cost } }
    if (await recorded(db, entry)) return
    requireThat((await reliefUsed(db, house, cycle))[asset] + units <= relief.limit, 'plafond', 'Le plafond de secours de la Maison est atteint pour cette matière.')
    requireThat(await available(db, owner, 'C') >= cost, 'crédits', 'La trésorerie disponible ne couvre pas cet achat.')
    const { used, cap } = await storage(db, fief, cycle)
    requireThat(used[asset] + units <= cap[asset], 'capacité', 'Le dépôt ne peut pas recevoir tout le lot.')
    await post(db, entry, [{ asset: 'C', units: cost, from: owner, to: 'puits:secours' }, { asset, units, from: 'source:secours', to: owner, fief }])
    await recordOfficialDuty(db,member.id,await isLord(db,member),'achat de secours pour la Maison',id)
    return
  }
  if (f.operation === 'retirer-projet') {
    const prior=await one(db,"UPDATE eco_projects SET state='retiré' WHERE id=$1 AND fief=$2 AND house=$3 AND cycle=$4 AND state='préparé' RETURNING task", [id, fief, house, cycle])
    if(prior?.task==='établissement')await db.query("UPDATE pro_facilities SET state='écarté',revision=revision+1 WHERE id=$1",[id])
    return
  }
  requireThat(f.operation === 'projet', 'opération', 'Opération inconnue.')
  const [task, building, ...extra] = field(f, 'modèle', 100).split('/')
  requireThat(Object.hasOwn(projectCosts, task) && ['entrepôt', 'fortification', 'exploitation', 'légion', 'escadre', 'chantier naval'].includes(building) && !extra.length, 'projet', 'Modèle de projet inconnu.')
  const existing = await one(db, 'SELECT * FROM eco_projects WHERE id=$1', [id])
  if (existing) {
    requireThat(existing.actor === a.id && existing.house === house && existing.fief === fief && existing.cycle === cycle &&
      existing.task === task && existing.building === building, 'référence', 'Cette référence appartient à un autre projet.')
    return
  }
  const block = await projectBlock(db, house, fief, cycle, task, building)
  requireThat(!block, 'projet', block)
  const count=f.effectif===undefined?1:integer(f.effectif,3)
  const create=f.formation==='creer'
  const military=task==='escadre'||task==='légion'&&await cohortsEnabled(db,cycle)
  requireThat(military||(!f.formation&&count===1),'projet','La personnalisation nécessite un recrutement militaire ouvert.')
  let slot:number|null=null,target:string|null=null
  if (military) {
    requireThat(await isLord(db,member),'mandat','Seul le titulaire de la Maison peut engager une cohorte ou une escadre.')
    const free=await recruitmentSlot(db,fief,cycle,task)
    requireThat(free,'créneau','Le plafond de recrutement de ce fief est atteint.')
    const site=await recruitmentSite(db,house,cycle,fief,task)
    target=site.target??null
    requireThat(!site.existing||target&&site.size,'formation','Attendez la mise en service de la formation pour la renforcer.')
    if(f.formation)requireThat(create?!target:f.formation==='renforcer'&&target&&target===f.cible,'formation','La situation a changé. Actualisez le recrutement avant de confirmer.')
    requireThat(task!=='légion'||target||count===1,'formation','Une légion commence avec une seule cohorte.')
    requireThat(count<=Math.min(site.remaining,free.free),'créneau','Cet effectif dépasse les places disponibles.')
    slot=free.slot
  } else requireThat(!await one(db,"SELECT 1 FROM eco_projects WHERE fief=$1 AND cycle=$2 AND recruit_slot IS NULL AND state IN ('préparé','exécuté')",[fief,cycle]),'créneau','Un projet occupe déjà ce créneau.')
  const units=[id]
  for(let i=0;i<count;i++){
    if(i){
      units.push(randomUUID())
      slot=(await recruitmentSlot(db,fief,cycle,task))!.slot
    }
    await db.query('INSERT INTO eco_projects(id,cycle,house,fief,actor,task,building,recruit_slot) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[units[i],cycle,house,fief,a.id,task,building,slot])
  }
  if(create)await saveRecruitment(db,f,house,member.id,a.id,id,task,decode)
  if(military)await db.query('INSERT INTO war_recruitment_units(project,identity_project,target) SELECT unnest($1::uuid[]),$2,$3',[units,create?id:null,target])
}
export async function resolveProjects(db: Db, cycle: number) {
  const results = []
  for (const p of await rows(db, "SELECT p.*,u.target FROM eco_projects p LEFT JOIN war_recruitment_units u ON u.project=p.id WHERE p.cycle=$1 AND p.state='préparé' ORDER BY p.created_at,p.id", [cycle])) {
    let reason = await projectBlock(db, p.house, p.fief, cycle, p.task, p.building,p.id)
    if (!(await authority(db, { id: p.actor, elevated: false }, p.house)).manage) reason = 'Le mandat du porteur a pris fin.'
    if (p.recruit_slot && !await one(db,`SELECT 1 FROM pro_players m JOIN titles t ON t.person=m.id AND t.house=m.house
        WHERE m.account=$1 AND m.house=$2 AND t.ended_at IS NULL`,[p.actor,p.house])) reason='Le mandat de recrutement a pris fin.'
    if(!reason&&p.recruit_slot)reason=await changedRecruitmentSite(db,p.id,p.house,cycle,p.fief,p.task)
    const registration=p.task==='établissement' ? await one(db,'SELECT owner FROM pro_facilities WHERE id=$1',[p.id]) : undefined
    const cost = projectCosts[p.task as keyof typeof projectCosts], owner = registration?.owner || houseAccount(p.house)
    if (!reason && (await available(db, owner, 'C') < cost.C || await available(db, owner, 'A', p.fief) < cost.A)) reason = 'Le financement disponible est insuffisant.'
    if (!reason) await post(db, {      
id: 'ouvrage/' + p.id, cycle, kind: 'projet', label: p.task === 'réparer' ? 'Réparation d’un ouvrage' : p.task === 'légion' ? (p.target?'Recrutement de cohorte':'Levée de légion') : 'Construction · '+p.building,
      actor: p.actor, detail: { fief: p.fief, house: p.house, building: p.building, due: cycle + 1 }    
}, [
      { asset: 'C', units: cost.C, from: owner, to: 'puits:ouvrage' },
      { asset: 'A', units: cost.A, from: owner, to: 'puits:ouvrage', fief: p.fief }])
    await db.query('UPDATE eco_projects SET state=$2,reason=$3 WHERE id=$1', [p.id, reason ? 'écarté' : 'exécuté', reason])
    if(registration)await db.query('UPDATE pro_facilities SET state=$2,revision=revision+1 WHERE id=$1',[p.id,reason?'écarté':'construit'])
    results.push({ projet: p.id, résultat: reason || 'exécuté' })
  }
  return results
}
export async function publicDepots(db: Db) {
  return (await publicWorlds(db)).map(w => w.id)
}
export async function localOffers(db: Db, cycle: number, publicIds?:string[]) {
  const known = publicIds ?? await publicDepots(db)
  return rows(db, `SELECT o.*,f.name FROM eco_offers o JOIN fiefs f ON f.id=o.fief WHERE o.cycle=$1
    AND o.state='ouverte' AND o.fief=ANY($2::text[]) ORDER BY o.created_at DESC,o.id`, [cycle, known])
}
async function buyOrder(db:Db,a:Actor,f:Fields,cycle:number,id:string):Promise<void> {
  const opening=f.operation==='ordre-ouvrir'
  requireThat(f.operation==='ordre-servir'||f.compte==='maison','compte','Seule une Maison peut publier ou retirer un ordre.')
  const {member,owner}=await onDuty(db,a,f.compte==='maison',f.operation==='ordre-servir')
  const order=await one(db,'SELECT * FROM eco_buy_orders WHERE id=$1 FOR UPDATE',[id])
  if(opening){
    const fief=field(f,'fief',160),asset=f.matière as Material
    const quantity=integer(f.quantité),price=integer(f.prix)
    requireThat(materials.includes(asset),'matière','Matière inconnue.')
    if(order){
      requireThat(order.actor===a.id&&order.house===member.house&&order.cycle===cycle&&order.fief===fief&&
        order.resource===asset&&order.quantity===quantity&&order.price===price,'référence','Cette référence appartient à un autre ordre.')
      return
    }
    requireThat((await publicDepots(db)).includes(fief),'dépôt','Choisissez un dépôt publié dans l’Atlas.')
    requireThat(await available(db,owner,'C')>=price,'crédits','Le trésor disponible ne couvre pas cet ordre.')
    await db.query(`INSERT INTO eco_buy_orders(id,cycle,house,actor,fief,resource,quantity,price)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[id,cycle,member.house,a.id,fief,asset,quantity,price])
    await audit(db,a.id,'bourse.ordre-ouvert',id)
    return
  }
  requireThat(order&&order.cycle===cycle,'ordre','Ordre indisponible.')
  if(f.operation==='ordre-retirer'){
    requireThat(order.house===member.house&&['ouvert','retiré'].includes(order.state),'ordre','Cet ordre ne peut pas être retiré.')
    if(order.state==='retiré')return
    await db.query("UPDATE eco_buy_orders SET state='retiré' WHERE id=$1",[id])
    await audit(db,a.id,'bourse.ordre-retiré',id)
    return
  }
  requireThat(order.actor!==a.id&&owner!==houseAccount(order.house)&&
    !(member.house===order.house&&(await authority(db,a,order.house)).manage),'ordre','Vous ne pouvez pas servir votre propre ordre.')
  if(order.sale&&await one(db,'SELECT 1 FROM eco_offers WHERE id=$1 AND actor=$2 AND seller=$3',[order.sale,a.id,owner]))return
  requireThat(order.state==='ouvert','ordre','Cet ordre n’est plus disponible.')
  const buyer={id:order.actor,elevated:false}
  requireThat((await authority(db,buyer,order.house)).manage,'mandat','Le mandat d’achat doit être renouvelé.')
  // Offre et règlement dans la transaction de campagne. Aucune offre intermédiaire n’est visible.
  const sale=randomUUID(),ref={cycle:String(cycle),id:sale}
  await marketOrder(db,a,{...ref,operation:'offrir',compte:f.compte,fief:order.fief,matière:order.resource,
    quantité:String(order.quantity),prix:String(order.price)})
  await db.query("UPDATE eco_buy_orders SET state='exécuté',sale=$2 WHERE id=$1",[id,sale])
  await marketOrder(db,buyer,{...ref,operation:'acheter',compte:'maison'})
  await audit(db,a.id,'bourse.ordre-exécuté',id,sale)
  await notify(db,order.actor,'Ordre d’achat exécuté · '+order.quantity+' u. de '+names[order.resource as Material]+
    ' pour '+order.price+' C. Retrouvez le dépôt dans la Bourse des matières.')
}

export async function marketOrder(db: Db, a: Actor, f: Fields) {
  const cycle = await openForOrders(db, integer(f.cycle)), id = requestId(f)
  requireThat(['personnage', 'maison'].includes(f.compte), 'compte', 'Choisissez le propriétaire des fonds.')
  if(['ordre-ouvrir','ordre-servir','ordre-retirer'].includes(f.operation))return buyOrder(db,a,f,cycle,id)
  const { owner } = await onDuty(db, a, f.compte === 'maison', f.operation === 'offrir')
  const offer = await one(db, 'SELECT * FROM eco_offers WHERE id=$1', [id])
  if (f.operation === 'offrir') {
    const fief = field(f, 'fief', 160), asset = f.matière as Material
    const units = integer(f.quantité), price = integer(f.prix)
    requireThat(materials.includes(asset), 'matière', 'Matière inconnue.')
    if (offer) {
      requireThat(offer.actor === a.id && offer.cycle === cycle && offer.seller === owner && offer.fief === fief && offer.resource === asset &&
        offer.quantity === units && offer.price === price, 'référence', 'Cette référence appartient à une autre offre.')
      return
    }
    requireThat((await publicDepots(db)).includes(fief), 'dépôt', 'Choisissez un dépôt publié dans l’Atlas.')
    requireThat(await available(db, owner, asset, fief) >= units, 'stock', 'Le stock disponible ne couvre pas ce lot.')
    await db.query('INSERT INTO eco_offers(id,cycle,fief,seller,actor,resource,quantity,price) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [id, cycle, fief, owner, a.id, asset, units, price])
    return
  }
  requireThat(offer && offer.cycle === cycle, 'offre', 'Offre indisponible.')
  if (f.operation === 'retirer-offre') {
    requireThat(offer.seller === owner && ['ouverte', 'retirée'].includes(offer.state), 'offre', 'Cette offre ne peut pas être retirée.')
    await db.query("UPDATE eco_offers SET state='retirée' WHERE id=$1", [id])
    return
  }
  requireThat(f.operation === 'acheter' && (await publicDepots(db)).includes(offer.fief), 'offre', 'Offre indisponible.')
  if (offer.state === 'vendue' && offer.buyer === owner && offer.accepted_by === a.id) return
  requireThat(offer.state === 'ouverte' && offer.seller !== owner, 'offre', 'Ce lot est indisponible.')
  // Recheck the seller's authority even when the offer was published before revocation.
  const seller = await activeMember(db, offer.actor)
  requireThat(seller && (offer.seller === 'personne:' + seller.id ||
    (offer.seller === houseAccount(seller.house) && seller.skills.includes('NEGOCE') &&
      (await authority(db, { id: offer.actor, elevated: false }, seller.house)).manage)), 'mandat', 'Le vendeur doit renouveler son mandat.')
  requireThat(await available(db, owner, 'C') >= offer.price, 'crédits', 'Les crédits disponibles sont insuffisants.')
  await db.query("UPDATE eco_offers SET state='vendue',buyer=$2,accepted_by=$3 WHERE id=$1", [id, owner, a.id])
  requireThat(await available(db, offer.seller, offer.resource, offer.fief) >= offer.quantity, 'stock', 'Le lot n’est plus couvert.')
  await post(db, {    
id: 'vente/' + id, kind: 'vente', cycle, label: 'Vente ferme au dépôt', actor: a.id,
    detail: { offer: id, fief: offer.fief, price: offer.price, units: offer.quantity, asset: offer.resource }  
}, [
    { asset: 'C', units: offer.price, from: owner, to: offer.seller },
    { asset: offer.resource, units: offer.quantity, from: offer.seller, to: owner, fief: offer.fief }])
}
export async function appointIntendant(db: Db, a: Actor, f: Fields) {
  const person = await activeMember(db, f.personne)
  requireThat(person && ['accorder', 'retirer'].includes(f.choix), 'mandat', 'Choisissez un membre actif et une décision.')
  const reason = field(f, 'motif', 500)
  if (f.choix === 'retirer') await db.query("DELETE FROM mandates WHERE account=$1 AND role='intendance' AND scope=$2", [f.personne, person.house])
  else await db.query("INSERT INTO mandates(account,role,scope) VALUES($1,'intendance',$2) ON CONFLICT DO NOTHING", [f.personne, person.house])
  await audit(db, a.id, 'économie.mandat', f.personne, person.house + ' · ' + reason)
}
