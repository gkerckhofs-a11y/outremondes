import { publicWorlds } from './atlas'
import { resources, type Resource } from './economy-rules'
import { requireIndividualModule } from './individual-modules'
import { listTradeablePossessionModels, reservePossession, transferablePossession, transferPossession } from './possessions'
import { auraEnabled, ownAura, reserveAura } from './aura'
import { audit, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { available, economyTest, openForOrders, personalAccount, post } from './economy-ledger'
import { amount, mayContact, profile, uuid, visitor } from './professional'

const reservation = (id: string) => 'vente/'+id

export async function auraSalesEnabled(db: Db) {
  return await economyTest(db) && await auraEnabled(db)
}

export async function auraSaleContacts(db: Db, person: {id:string; house:string; account:string}) {
  return rows(db,`SELECT p.id,p.name FROM pro_players p WHERE p.id<>$1 AND (p.published OR p.house=$2)
    AND NOT EXISTS(SELECT 1 FROM aura_wallets w WHERE w.person=p.id AND w.closed_at IS NOT NULL)
    AND NOT EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=$3 AND b.contact=p.account) OR (b.contact=$3 AND b.owner=p.account))
    ORDER BY p.name,p.id`,[person.id,person.house,person.account])
}

export async function ownAuraSales(db: Db, person: string) {
  return rows(db,`SELECT s.*,coalesce(p.sheet->>'nom','Personnage') AS counterpart,f.name AS depot_name FROM aura_sales_v51 s
    JOIN people p ON p.id=CASE WHEN seller=$1 THEN buyer ELSE seller END LEFT JOIN fiefs f ON f.id=s.depot
    WHERE seller=$1 OR buyer=$1 ORDER BY created_at DESC,s.id LIMIT 100`,[person])
}

async function releaseSale(db: Db, id: string, state: 'accepted'|'cancelled'|'refused'|'expired') {
  await db.query("UPDATE aura_reservations SET state='released',resolved_at=now() WHERE reference=$1 AND state='reserved'",[reservation(id)])
  await db.query("UPDATE aura_sales_v51 SET state=$2,decided_at=now() WHERE id=$1 AND state='offered'",[id,state])
}

export async function expireAuraSales(db: Db, cycle:number) {
  for (const sale of await rows(db,"SELECT id FROM aura_sales_v51 WHERE state='offered' AND cycle<=$1 ORDER BY id",[cycle])) {
    await releaseSale(db,sale.id,'expired')
  }
}

export async function cancelAuraSalesAtDeath(db: Db, person:string) {
  for (const sale of await rows(db,"SELECT id FROM aura_sales_v51 WHERE state='offered' AND (seller=$1 OR buyer=$1) ORDER BY id",[person])) {
    await releaseSale(db,sale.id,'cancelled')
  }
}

export async function auraSaleAction(db: Db, actor: Actor, fields: Fields) {
  requireThat(await auraSalesEnabled(db),'aura_inactive','Les ventes d’Aura sont fermées.')
  requireThat(fields.accord==='oui','aura_vente','Confirmez votre décision.')
  const p=await visitor(db,actor), id=uuid(fields.id)
  await ownAura(db,actor,p.id)
  const prior=await one(db,'SELECT * FROM aura_sales_v51 WHERE id=$1 FOR UPDATE',[id])
  if (fields.operation==='proposer') {
    const cycle=await openForOrders(db,Number(fields.cycle)), buyer=uuid(fields.destinataire)
    const points=amount(fields.points,1_000_000), price=amount(fields.prix,1_000_000)
    const asset=fields.ressource||'C'
    requireThat(asset==='objet' || resources.includes(asset as Resource),'aura_vente','Choisissez une contrepartie autorisée.')
    const depot=['V','A','N'].includes(asset) ? fields.depot : null
    requireThat(!['V','A','N'].includes(asset) || depot && (await publicWorlds(db,depot)).length>0,
      'aura_vente_dépôt','Choisissez un dépôt connu de l’Atlas pour les ressources.')
    const model=asset==='objet' ? uuid(fields.modèle) : null
    const wanted=model ? (await listTradeablePossessionModels(db)).find(entry=>entry.id===model) : null
    requireThat(!model || wanted,'aura_vente_objet','Choisissez un modèle d’objet personnel échangeable.')
    if (model) await requireIndividualModule(db,'possessions',cycle)
    requireThat(points>0 && price>0,'aura_vente','Proposez des points d’Aura et un prix positif en crédits.')
    if (prior) {
      requireThat(prior.seller===p.id && prior.buyer===buyer && prior.cycle===cycle && prior.points===points && prior.price===price &&
        prior.asset===asset && prior.depot===depot && prior.wanted_model===model,
        'aura_vente','Cette référence appartient à une autre offre.')
      return
    }
    const contact=await profile(db,buyer)
    requireThat(contact && (await auraSaleContacts(db,p)).some(entry=>entry.id===buyer),
      'aura_vente','Ce destinataire est indisponible.')
    await reserveAura(db,actor,p.id,points,'vente-aura',reservation(id))
    await db.query(`INSERT INTO aura_sales_v51(id,seller,buyer,cycle,points,price,asset,depot,wanted_model,wanted_name)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [id,p.id,buyer,cycle,points,price,asset,depot,model,wanted?.name??null])
    await notify(db,contact.account,'Une offre d’échange vous attend dans Mon Nexus.')
    await audit(db,actor.id,'aura-vente-proposée',id)
    return
  }
  const action=fields.operation
  requireThat(prior && (action==='retirer' ? prior.seller===p.id : ['accepter','refuser'].includes(action) && prior.buyer===p.id),
    'aura_vente','Cette offre est indisponible.')
  const state=action==='accepter' ? 'accepted' : action==='retirer' ? 'cancelled' : 'refused'
  if (prior.state===state) return
  requireThat(prior.state==='offered','aura_vente','Cette offre est déjà résolue.')
  let received:string|null=null
  if (state==='accepted') {
    await openForOrders(db,prior.cycle)
    requireThat(await profile(db,prior.seller) && await mayContact(db,prior.seller,p.id),
      'aura_vente','Cette offre ne peut plus être acceptée.')
    const held=await one(db,`SELECT 1 FROM aura_reservations r JOIN aura_wallets w ON w.person=r.person AND w.closed_at IS NULL
      WHERE r.reference=$1 AND r.person=$2 AND r.amount=$3 AND r.state='reserved'`,[reservation(id),prior.seller,prior.points])
    requireThat(held,'aura_vente','Les points de cette offre ne sont plus réservés.')
    const buyer=personalAccount(p.id), seller=personalAccount(prior.seller)
    if (prior.asset==='objet') {
      await requireIndividualModule(db,'possessions',prior.cycle)
      const item=uuid(fields.objet), possession=await transferablePossession(db,p.id,item)
      requireThat(possession.model===prior.wanted_model,'aura_vente_objet','Choisissez un bien du modèle demandé.')
      const hold={ref:prior.possession_ref,item,owner:p.id,quantity:prior.price}
      await reservePossession(db,hold)
      received=await transferPossession(db,{...hold,recipient:prior.seller})
    } else {
      requireThat(await available(db,buyer,prior.asset,prior.depot??undefined)>=prior.price,
        prior.asset==='C'?'aura_vente_crédits':'aura_vente_dépôt','La contrepartie n’est pas disponible au dépôt prévu.')
    }
    await post(db,{id:'aura/vente/'+id,cycle:prior.cycle,kind:'aura-vente',actor:actor.id,label:'Échange privé d’Aura',
      detail:{sale:id}},[{asset:'I',units:prior.points,from:seller,to:buyer},
      ...(prior.asset==='objet'?[]:[{asset:prior.asset as Resource,units:prior.price,from:buyer,to:seller,fief:prior.depot??undefined}])])
  }
  await releaseSale(db,id,state)
  if (received) await db.query('UPDATE aura_sales_v51 SET received_item=$2 WHERE id=$1',[id,received])
  await audit(db,actor.id,'aura-vente-'+state,id)
}
