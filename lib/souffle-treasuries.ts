import { audit, field, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { available, openForOrders, personalAccount, post, recorded } from './economy-ledger'
import { resources, type Resource } from './economy-rules'
import { amount, mayContact, profile, uuid, type Professional } from './professional'
import { souffleEnabled } from './souffle-offices'
import { bishopDioceses, diocesanBishop } from './souffle-synods'

export const souffleAccount = (treasury: string) => 'souffle:' + treasury

function assetOf(value: string) {
  requireThat(resources.includes(value as Resource),'souffle_trésor','Choisissez des crédits ou une ressource matérielle.')
  return value as Resource
}

async function transferTerms(db: Db, fields: Fields) {
  const asset = assetOf(fields.ressource)
  const units = amount(fields.quantite,1000000)
  requireThat(units>0,'souffle_trésor','Indiquez une quantité positive.')
  const depot = asset==='C' ? null : field(fields,'depot',120)
  requireThat((asset==='C' && !fields.depot) || (depot && await one(db,'SELECT 1 FROM fiefs WHERE id=$1',[depot])),
    'souffle_dépôt','Choisissez le dépôt exact des biens ou laissez-le vide pour les crédits.')
  return {asset,units,depot}
}

export async function treasuriesForBishop(db: Db, person: string) {
  return rows(db,`SELECT t.id,t.diocese FROM souffle_treasuries_v51 t WHERE EXISTS(
    SELECT 1 FROM souffle_offices_v51 o WHERE o.holder=$1 AND o.state='active'
      AND o.tradition='naera' AND o.role='évêque' AND lower(o.place)=lower(t.diocese)) ORDER BY t.diocese,t.id`,[person])
}

export async function prepareSynodBudget(db: Db, bishop: Professional, fields: Fields, poll: string, diocese: string) {
  if (!fields.trésor) {
    requireThat(!fields.bénéficiaire && !fields.quantite && !fields.ressource && !fields.depot,
      'souffle_trésor','Choisissez un trésor pour soumettre un mandat de dépense.')
    return
  }
  const treasury = await one(db,'SELECT id FROM souffle_treasuries_v51 WHERE id=$1 AND lower(diocese)=lower($2)',
    [uuid(fields.trésor),diocese])
  requireThat(treasury,'souffle_trésor','Choisissez le trésor du diocèse de ce synode.')
  const recipient = await profile(db,uuid(fields.bénéficiaire))
  requireThat(recipient && recipient.id!==bishop.id && await mayContact(db,bishop.id,recipient.id) &&
    await one(db,'SELECT 1 FROM pro_players WHERE id=$1 AND (published OR house=$2)',[recipient.id,bishop.house]),
    'souffle_trésor','Choisissez un bénéficiaire actif et accessible, distinct de l’évêque.')
  const {asset,units,depot}=await transferTerms(db,fields)
  await db.query('INSERT INTO souffle_budget_orders_v51(poll,treasury,recipient,asset,units,depot) VALUES($1,$2,$3,$4,$5,$6)',
    [poll,treasury.id,recipient.id,asset,units,depot])
}

export async function synodBudgetTerms(db: Db, poll: string) {
  return one(db,`SELECT b.*,coalesce(p.sheet->>'nom','Personnage') AS recipient_name,f.name AS depot_name
    FROM souffle_budget_orders_v51 b JOIN people p ON p.id=b.recipient LEFT JOIN fiefs f ON f.id=b.depot
    WHERE b.poll=$1`,[poll])
}

export async function souffleTreasuryAction(db: Db, actor: Actor, person: Professional, fields: Fields) {
  requireThat(await souffleEnabled(db),'souffle_fermé','Les trésors diocésains sont fermés.')
  const id=uuid(fields.id)
  if (fields.operation==='souffle-ouvrir-trésor') {
    const office=(await bishopDioceses(db,person.id)).find(o=>o.id===fields.diocèse)
    requireThat(person.profession==='DESSERVANT' && office,'souffle_trésor','Choisissez un de vos diocèses.')
    const treasury=await one(db,`INSERT INTO souffle_treasuries_v51(id,diocese,registered_by)
      VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id`,[id,office.place,actor.id])
    requireThat(treasury,'souffle_trésor','Un trésor est déjà ouvert pour ce diocèse.')
    await audit(db,actor.id,fields.operation,id)
    return
  }
  requireThat(fields.accord==='oui','souffle_trésor','Confirmez le transfert.')
  const cycle=await openForOrders(db,Number(fields.cycle))
  if (fields.operation==='souffle-don-diocèse') {
    const treasury=await one(db,'SELECT id FROM souffle_treasuries_v51 WHERE id=$1',[uuid(fields.trésor)])
    requireThat(treasury,'souffle_trésor','Choisissez un trésor diocésain.')
    const {asset,units,depot}=await transferTerms(db,fields)
    const from=personalAccount(person.id)
    const entry={id:'souffle/don/'+id,cycle,kind:'don-diocésain',actor:actor.id,label:'Don volontaire au diocèse',
      detail:{treasury:treasury.id,asset,units,depot}}
    if (await recorded(db,entry)) return
    requireThat(await available(db,from,asset,depot??undefined)>=units,'souffle_solde','Le solde disponible à ce dépôt est insuffisant.')
    await post(db,entry,[{asset,units,from,to:souffleAccount(treasury.id),fief:depot??undefined}])
  } else {
    requireThat(fields.operation==='souffle-payer-synode','souffle_trésor','Transfert inconnu.')
    const order=await one(db,`SELECT b.*,t.diocese,p.kind,p.result,p.diocese AS poll_diocese,a.poll AS promulgated
      FROM souffle_budget_orders_v51 b JOIN souffle_treasuries_v51 t ON t.id=b.treasury
      JOIN souffle_polls_v51 p ON p.id=b.poll LEFT JOIN souffle_acts_v51 a ON a.poll=b.poll
      WHERE b.poll=$1 FOR UPDATE OF b`,[id])
    requireThat(order?.kind==='synode' && order.result?.adopted && order.promulgated &&
      order.diocese.toLowerCase()===order.poll_diocese.toLowerCase() && person.profession==='DESSERVANT' &&
      await diocesanBishop(db,person.id,order.diocese),'souffle_trésor','La dépense exige le mandat promulgué et l’évêque du diocèse.')
    if (order.executed_operation) return
    requireThat(order.recipient!==person.id && await profile(db,order.recipient),'souffle_trésor','Le bénéficiaire doit être actif et distinct de l’évêque payeur.')
    const asset=assetOf(order.asset), from=souffleAccount(order.treasury)
    requireThat(await available(db,from,asset,order.depot??undefined)>=order.units,'souffle_solde','Le trésor ne couvre pas cette dépense au dépôt prévu.')
    const operation='souffle/dépense/'+id
    await post(db,{id:operation,cycle,kind:'dépense-diocésaine',actor:actor.id,label:'Mandat financier du synode',
      detail:{treasury:order.treasury,poll:id}},[{asset,units:order.units,from,to:personalAccount(order.recipient),fief:order.depot??undefined}])
    await db.query('UPDATE souffle_budget_orders_v51 SET executed_operation=$2 WHERE poll=$1',[id,operation])
  }
  await audit(db,actor.id,fields.operation,id)
}
