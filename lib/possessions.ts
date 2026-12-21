import { createHash, randomUUID } from 'node:crypto'
import { access } from 'node:fs/promises'
import { join } from 'node:path'
import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { economyTest } from './economy-ledger'
import { requireIndividualModule } from './individual-modules'
import { forbiddenOrdinaryModel, itemByModel, modelId, comptoirModelIllustration } from './comptoirs-rules'

export const possessionCategories = {
  'composant-biologique': 'Composants biologiques',
  'composant-mineral': 'Composants minéraux',
  preparation: 'Préparations',
  equipement: 'Équipements',
  prestige: 'Objets de prestige',
  oeuvre: 'Œuvres d’art',
  relique: 'Reliques',
  document: 'Documents',
  carte: 'Cartes',
  manuscrit: 'Manuscrits',
  inconnu: 'Objets inconnus',
} as const

type Category = keyof typeof possessionCategories
type Legality = 'licite' | 'restreint' | 'interdit'
type ItemStatus = 'active' | 'consumed' | 'destroyed'
type Edition = { work: string; version: number }
type Estimate = { amount: number; source: string; asOf: string }
type Sale = { amount: number; quantity: number; at: string }

export type PossessionView = {
  id: string; model: string | null; modelVersion: number | null;
  name: string; category: Category | null; description: string;
  rarity: string | null; stackable: boolean | null; legalStatus: Legality | null; effects: string | null;
  identified: boolean; status: ItemStatus;
  quantity: number; reserved: number; available: number;
  condition: string | null; provenance: string | null; creator: string | null; illustration: string | null;
  estimate: Estimate | null; lastPrice: Sale | null; canTransfer: boolean; ownershipRevision: number;
  edition: Edition | null;
  signature?: { title:string; dedication:string; maker:string; commissioner:string|null; signedAt:string } | null;
}

type PossessionRow = {
  id: string; model: string; model_version: number; owner: string; name: string; category: Category;
  description: string; rarity: string; stackable: boolean; legal_status: Legality; transferable: boolean; effects: string;
  identified: boolean; status: ItemStatus; quantity: number; reserved: number;
  condition: string; provenance: string; creator_name: string | null; illustration: string | null;
  estimate: number | null; estimate_source: string; estimate_date: Date;
  last_price: number | null; last_quantity: number; last_at: Date;
  ownership_revision: number; work: string | null; edition_version: number;
  mark_title:string|null;mark_dedication:string|null;mark_maker:string|null;mark_commissioner:string|null;mark_signed:Date|null;
}

const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
function uuid(raw: string | undefined) {
  requireThat(raw && uuidPattern.test(raw), 'possession-ref', 'Sélectionnez une référence du registre.')
  return raw.toLowerCase()
}
function whole(raw: string | undefined, min: number, max: number) {
  const value = Number(raw)
  requireThat(raw && /^\d+$/.test(raw) && Number.isSafeInteger(value) && value >= min && value <= max,
    'possession-quantité', 'Vérifiez la quantité ou la version saisie.')
  return value
}
function yesNo(raw: string) {
  requireThat(['oui', 'non'].includes(raw), 'possession-choix', 'Choisissez oui ou non.')
  return raw === 'oui'
}

const itemSql = `SELECT p.id,p.model,p.model_version,p.owner,p.quantity,p.status,p.identified,
  p.ownership_revision,p.condition,p.provenance,p.estimate,p.estimate_source,p.estimate_date,
  meta.name,meta.category,meta.description,meta.rarity,meta.stackable,meta.legal_status,meta.transferable,meta.illustration,meta.effects,
  w.id AS work,CASE WHEN w.id IS NOT NULL THEN meta.edition_version END AS edition_version,
  maker.sheet->>'nom' AS creator_name,
  mark.title AS mark_title,mark.dedication AS mark_dedication,mark.maker_name AS mark_maker,mark.commissioner_name AS mark_commissioner,mark.signed_at AS mark_signed,
  COALESCE((SELECT sum(r.quantity) FROM possession_reservations r WHERE r.item=p.id AND r.state='active'),0)::int AS reserved,
  sale.price AS last_price,sale.quantity AS last_quantity,sale.created_at AS last_at
  FROM possessions p JOIN possession_model_versions meta ON (meta.model,meta.version)=(p.model,p.model_version)
  LEFT JOIN people maker ON maker.id=p.creator AND maker.published
  LEFT JOIN comptoir_item_marks mark ON mark.item=p.id
  LEFT JOIN works w ON w.id=meta.work AND NOT w.hidden AND w.public_version IS NOT NULL
  LEFT JOIN LATERAL (SELECT m.price,m.quantity,m.created_at FROM possession_movements m
    WHERE (m.item=p.id OR m.received_item=p.id) AND m.kind='transfer' AND m.price IS NOT NULL
    ORDER BY m.created_at DESC,m.ref DESC LIMIT 1) sale ON true`

function eligible(item: PossessionRow) {
  return item.status === 'active' && item.identified && item.transferable && item.legal_status === 'licite'
}

function view(item: PossessionRow): PossessionView {
  const known = item.identified
  const available = item.status === 'active' ? item.quantity - item.reserved : 0
  return {
    id: item.id,
    model: known ? item.model : null,
    modelVersion: known ? item.model_version : null,
    name: known ? item.name : 'Objet non identifié',
    category: known ? item.category : null,
    description: known ? item.description : 'Les détails de cet objet restent inconnus.',
    rarity: known ? item.rarity : null,
    stackable: known ? item.stackable : null,
    legalStatus: known ? item.legal_status : null,
    effects: known ? item.effects : null,
    identified: known,
    status: item.status,
    quantity: item.quantity,
    reserved: item.reserved,
    available,
    condition: known ? item.condition : null,
    provenance: known ? item.provenance : null,
    creator: known ? item.creator_name : null,
    signature:known&&item.mark_title&&item.mark_maker&&item.mark_signed?{title:item.mark_title,dedication:item.mark_dedication||'',maker:item.mark_maker,commissioner:item.mark_commissioner,signedAt:item.mark_signed.toISOString()}:null,
    illustration: known ? (item.illustration || comptoirModelIllustration(item.model)) : null,
    estimate: known && item.estimate !== null
      ? { amount: item.estimate, source: item.estimate_source, asOf: item.estimate_date.toISOString() } : null,
    lastPrice: known && item.last_price !== null
      ? { amount: item.last_price, quantity: item.last_quantity, at: item.last_at.toISOString() } : null,
    canTransfer: eligible(item) && available > 0,
    ownershipRevision: item.ownership_revision,
    edition: known && item.work ? { work: item.work, version: item.edition_version } : null,
  }
}

export async function listPossessions(db: Db, owner: string) {
  if (!await economyTest(db) || !uuidPattern.test(owner)) return []
  const items = await rows<PossessionRow>(db, itemSql + ` WHERE p.owner=$1 AND NOT EXISTS(SELECT 1 FROM comptoir_company_assets a WHERE a.item=p.id AND a.state IN ('held','listed')) AND EXISTS(SELECT 1 FROM civil_players WHERE id=$1)
    ORDER BY CASE WHEN p.identified THEN lower(meta.name) ELSE 'objet non identifié' END,p.id`, [owner])
  return items.map(view)
}

export async function possessionForOwner(db: Db, owner: string, item: string) {
  if (!await economyTest(db) || !uuidPattern.test(owner) || !uuidPattern.test(item)) return null
  const found = await one<PossessionRow>(db, itemSql + ` WHERE p.owner=$1 AND p.id=$2 AND NOT EXISTS(SELECT 1 FROM comptoir_company_assets a WHERE a.item=p.id AND a.state IN ('held','listed'))
    AND EXISTS(SELECT 1 FROM civil_players WHERE id=$1)`, [owner, item])
  return found ? view(found) : null
}

export async function possessionHistory(db: Db, owner: string, item: string) {
  const holding = await possessionForOwner(db, owner, item)
  if (!holding) return []
  return rows<{ kind: string; quantity: number; at: Date; reference: string }>(db, `SELECT
    kind,quantity,created_at AS at,ref AS reference FROM possession_movements
    WHERE (item=$2 OR received_item=$2) AND (from_owner=$1 OR to_owner=$1)
    ORDER BY created_at DESC,ref,kind LIMIT 100`, [owner, item])
}

export async function transferablePossession(db: Db, owner: string, item: string) {
  const holding = await possessionForOwner(db, owner, item)
  requireThat(holding?.canTransfer, 'possession-cession', 'Ce bien n’est pas disponible pour un échange.')
  return holding
}

export async function listTradeablePossessionModels(db: Db) {
  if (!await economyTest(db)) return []
  return rows<{ id: string; name: string }>(db, `SELECT model AS id,name FROM (
    SELECT DISTINCT ON(model) model,name,category,legal_status,transferable FROM possession_model_versions
    WHERE published_at IS NOT NULL ORDER BY model,version DESC
  ) catalogue WHERE category<>'inconnu' AND legal_status='licite' AND transferable ORDER BY lower(name),model`)
}

type Hold = { ref: string; item: string; owner: string; quantity: number }
type Transfer = Hold & { recipient: string; price?: number }
type Reservation = { owner: string; quantity: number; state: 'active' | 'released' | 'transferred';
  received_item: string | null; recipient: string | null; settled_price: number | null }

async function lockItem(db: Db, id: string) {
  const item = await one<PossessionRow>(db, itemSql + ' WHERE p.id=$1 FOR UPDATE OF p', [uuid(id)])
  requireThat(item, 'possession-ref', 'Ce bien n’est plus disponible.')
  return item
}

async function lockHold(db: Db, input: Hold) {
  const reservation = await one<Reservation>(db, 'SELECT * FROM possession_reservations WHERE ref=$1 AND item=$2 FOR UPDATE',
    [uuid(input.ref), uuid(input.item)])
  requireThat(Number.isSafeInteger(input.quantity) && input.quantity > 0 && input.quantity <= 1000000,
    'possession-quantité', 'Choisissez une quantité entière positive.')
  requireThat(!reservation || (reservation.owner === uuid(input.owner) && reservation.quantity === input.quantity),
    'possession-référence', 'Cette référence appartient à une autre réservation.')
  return reservation
}

async function recordMovement(db: Db, kind: string, input: Hold & {
  received?: string; target?: string; from?: string; price?: number; note?: string
}) {
  await db.query(`INSERT INTO possession_movements(ref,item,kind,received_item,from_owner,to_owner,quantity,price,note)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [input.ref, input.item, kind, input.received ?? null,
    input.from ?? null, input.target ?? null, input.quantity, input.price ?? null, input.note ?? ''])
}

// These routines run inside the caller's economic transaction with its own permission and flag checks.
export async function reservePossession(db: Db, input: Hold): Promise<void> {
  const item = await lockItem(db, input.item)
  const prior = await lockHold(db, input)
  if (prior) return
  requireThat(item.owner === uuid(input.owner) && eligible(item)
    && await one(db, 'SELECT 1 FROM civil_players WHERE id=$1', [input.owner]),
  'possession-cession', 'Ce bien n’est pas disponible pour un échange.')
  requireThat(item.quantity - item.reserved >= input.quantity,
    'possession-stock', 'La quantité disponible ne couvre pas cet engagement.')
  await db.query(`INSERT INTO possession_reservations(ref,item,owner,quantity) VALUES($1,$2,$3,$4)`,
    [input.ref, input.item, input.owner, input.quantity])
  await recordMovement(db, 'reserve', { ...input, from: input.owner })
}

export async function releasePossession(db: Db, input: Hold): Promise<void> {
  await lockItem(db, input.item)
  const hold = await lockHold(db, input)
  requireThat(hold && hold.state !== 'transferred', 'possession-réservation', 'Cette réservation ne peut plus être libérée.')
  if (hold.state === 'released') return
  await db.query(`UPDATE possession_reservations SET state='released',settled_at=statement_timestamp()
    WHERE ref=$1 AND item=$2`, [input.ref, input.item])
  await recordMovement(db, 'release', { ...input, target: input.owner })
}

export async function transferPossession(db: Db, input: Transfer): Promise<string> {
  const recipient = uuid(input.recipient)
  requireThat(recipient !== uuid(input.owner), 'possession-destinataire', 'Choisissez un autre propriétaire.')
  requireThat(input.price === undefined || (Number.isSafeInteger(input.price) && input.price >= 0 && input.price <= 2147483647),
    'possession-prix', 'Le prix d’acquisition doit être un montant entier positif ou nul.')
  const item = await lockItem(db, input.item)
  const hold = await lockHold(db, input)
  requireThat(hold && hold.state !== 'released', 'possession-réservation', 'La réservation du bien n’est plus valable.')
  if (hold.state === 'transferred') {
    requireThat(hold.recipient === recipient && hold.settled_price === (input.price ?? null),
      'possession-référence', 'Cette référence appartient à un autre transfert.')
    return hold.received_item!
  }
  requireThat(item.owner === uuid(input.owner) && eligible(item) && item.quantity >= item.reserved
    && item.reserved >= input.quantity && await one(db, `SELECT 1 FROM civil_players WHERE id=ANY($1::uuid[])
      HAVING count(*)=2`, [[input.owner, recipient]]),
  'possession-cession', 'Le bien et les deux personnages doivent toujours être habilités.')

  let received = item.id
  if (input.quantity === item.quantity) {
    await db.query(`UPDATE possessions SET owner=$2,ownership_revision=ownership_revision+1
      WHERE id=$1`, [item.id, recipient])
  } else {
    received = randomUUID()
    await db.query(`UPDATE possessions SET quantity=quantity-$2 WHERE id=$1`, [item.id, input.quantity])
    await db.query(`INSERT INTO possessions(id,model,model_version,stackable,owner,quantity,identified,condition,provenance,
      creator,parent_item,estimate,estimate_source,estimate_date)
      SELECT $2,model,model_version,stackable,$3,$4,identified,condition,provenance,creator,id,
        estimate,estimate_source,estimate_date FROM possessions WHERE id=$1`, [item.id, received, recipient, input.quantity])
  }
  await db.query(`UPDATE possession_reservations SET state='transferred',received_item=$3,recipient=$4,
    settled_price=$5,settled_at=statement_timestamp() WHERE ref=$1 AND item=$2`,
  [input.ref, input.item, received, recipient, input.price ?? null])
  await recordMovement(db, 'transfer', { ...input, received, from: input.owner, target: recipient })
  return received
}

type ModelRow = {
  model: string; version: number; revision: number; name: string; category: Category; description: string; rarity: string;
  stackable: boolean; legal_status: Legality; transferable: boolean; illustration: string | null; effects: string;
  work: string | null; edition_version: number; published_at: Date | null;
}

export async function staffPossessionModels(db: Db, actor: Actor) {
  await permit(db, actor, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Le registre de préparation est réservé à la campagne d’essai.')
  return (await rows<ModelRow>(db, `WITH choices AS (
    (SELECT DISTINCT ON(model) * FROM possession_model_versions ORDER BY model,version DESC) UNION
    (SELECT DISTINCT ON(model) * FROM possession_model_versions WHERE published_at IS NOT NULL ORDER BY model,version DESC)
  ) SELECT * FROM choices ORDER BY lower(name),model,version DESC`)).map(m => ({
    id: m.model, version: m.version, revision: m.revision, name: m.name, category: m.category,
    description: m.description, rarity: m.rarity, stackable: m.stackable, legalStatus: m.legal_status,
    transferable: m.transferable, illustration: m.illustration, effects: m.effects,
    edition: m.work ? { work: m.work, version: m.edition_version } : null, publishedAt: m.published_at,
  }))
}

async function fixedEdition(db: Db, work: string, version: number) {
  requireThat(await one(db, `SELECT 1 FROM editions e JOIN works w ON w.id=e.work
    WHERE e.work=$1 AND e.version=$2 AND e.state='publié' AND w.public_version IS NOT NULL AND NOT w.hidden`, [work, version]),
  'possession-édition', 'Choisissez une version publiée de la Bibliothèque.')
}

async function modelFields(db: Db, f: Fields) {
  const name = field(f, 'nom', 140), category = field(f, 'categorie', 40)
  requireThat(Object.hasOwn(possessionCategories, category), 'possession-catégorie', 'Choisissez une catégorie de possession.')
  const folded = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  requireThat(!/^(?:c|v|a|n|credits?(?: imperia(?:l|ux))?|vivres|alliages?|nacre(?: noire)?|legions?|flottilles?|escadres?)$/.test(folded)
    && !(category === 'composant-mineral' && /\bnacre\b/.test(folded)),
  'possession-stratégique', 'Les crédits et les ressources stratégiques suivent leur registre officiel.')
  const legality = field(f, 'legalite', 20)
  requireThat(['licite', 'restreint', 'interdit'].includes(legality), 'possession-légalité', 'Choisissez un statut juridique.')
  const illustration = field(f, 'illustration', 240, false)
  if (illustration) {
    requireThat(/^\/art\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:webp|png|jpe?g)$/i.test(illustration),
      'possession-illustration', 'Choisissez un chemin vers une illustration du site, dans /art/.')
    requireThat(await access(join(process.cwd(), 'public', illustration)).then(() => true, () => false),
      'possession-illustration', 'Cette illustration ne figure pas dans les ressources du site.')
  }
  const work = f.ouvrage?.trim() ? uuid(f.ouvrage.trim()) : null
  const edition = work ? whole(f.edition, 1, 2147483647) : null
  requireThat(work || !f.edition?.trim(), 'possession-édition', 'Indiquez le document de la version sélectionnée.')
  if (work && edition) await fixedEdition(db, work, edition)
  return [name, category, field(f, 'description', 2500), field(f, 'rarete', 80), yesNo(f.empilable),
    legality, yesNo(f.cessible), illustration || null, field(f, 'effets', 1000, false), work, edition] as const
}

async function editModel(db: Db, actor: Actor, f: Fields) {
  const model = uuid(f.modele)
  requireThat(!await one(db,'SELECT 1 FROM secrets_objects WHERE model=$1',[model]),'secrets-modele','Cette référence est gérée dans le registre des Secrets.')
  if (f.operation === 'créer-modèle') {
    const fields = await modelFields(db, f)
    const inserted = await one(db, 'INSERT INTO possession_models(id,created_by) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id',
      [model, actor.id])
    if (!inserted) {
      const current = await one(db, `SELECT 1 FROM possession_models m JOIN possession_model_versions v ON v.model=m.id
        WHERE m.id=$1 AND m.created_by=$2 AND v.version=1 AND v.revision=1
        AND (v.name,v.category,v.description,v.rarity,v.stackable,v.legal_status,v.transferable,v.illustration,v.effects,v.work,v.edition_version)
        IS NOT DISTINCT FROM ($3::text,$4::text,$5::text,$6::text,$7::boolean,$8::text,$9::boolean,$10::text,$11::text,$12::uuid,$13::integer)`,
      [model, actor.id, ...fields])
      requireThat(current, 'possession-référence', 'Cette référence appartient déjà à un autre modèle.')
      return
    }
    await db.query(`INSERT INTO possession_model_versions(model,version,name,category,description,rarity,stackable,
      legal_status,transferable,illustration,effects,work,edition_version)
      VALUES($1,1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [model, ...fields])
    await audit(db, actor.id, 'possession.créer-modèle', model)
    return
  }

  const version = whole(f.version, 1, 2147483647), revision = whole(f.revision, 1, 2147483647)
  await one(db, 'SELECT id FROM possession_models WHERE id=$1 FOR UPDATE', [model])
  const current = await one<ModelRow>(db,
    'SELECT * FROM possession_model_versions WHERE model=$1 ORDER BY version DESC LIMIT 1 FOR UPDATE', [model])
  requireThat(current && current.version === version && current.revision === revision,
    'possession-version', 'Le modèle a changé. Rechargez sa dernière version.')
  if (f.operation === 'publier-modèle') {
    if (current.published_at) return
    if (current.work) await fixedEdition(db, current.work, current.edition_version)
    await db.query(`UPDATE possession_model_versions SET published_at=statement_timestamp() WHERE model=$1 AND version=$2`,
      [model, version])
  } else {
    const fields = await modelFields(db, f)
    if (current.published_at) {
      await db.query(`INSERT INTO possession_model_versions(model,version,name,category,description,rarity,stackable,
        legal_status,transferable,illustration,effects,work,edition_version)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`, [model, version + 1, ...fields])
    } else await db.query(`UPDATE possession_model_versions SET revision=revision+1,name=$3,category=$4,description=$5,
      rarity=$6,stackable=$7,legal_status=$8,transferable=$9,illustration=$10,effects=$11,work=$12,edition_version=$13
      WHERE model=$1 AND version=$2`, [model, version, ...fields])
  }
  await audit(db, actor.id, 'possession.' + f.operation, model)
}

type Mint = {
  ref: string; item: string; model: string; version: number; owner: string; quantity: number
  identified: boolean; condition: string; provenance: string; creator: string | null
  estimate: number | null; estimateSource: string | null
}

async function minted(db: Db, { ref, item, model, version, owner, quantity }: Mint, fingerprint: string) {
  const prior = await one(db, `SELECT EXISTS(SELECT 1 FROM possession_movements m WHERE m.item=p.id AND m.ref=$7 AND m.kind='mint'
    AND m.to_owner=$4 AND m.quantity=$5 AND m.note=$6) AND (p.model,p.model_version)=($2,$3) AS same
    FROM possessions p WHERE p.id=$1`, [item, model, version, owner, quantity, fingerprint, ref])
  requireThat(!prior || prior.same, 'possession-référence', 'Cette référence a déjà été utilisée pour une autre attribution.')
  return Boolean(prior)
}

async function insertMint(db: Db, input: Mint, stackable: boolean, fingerprint: string, secret=false) {
  requireThat(secret||!await one(db,'SELECT 1 FROM secrets_objects WHERE model=$1',[input.model]),'secrets-emission','Cette curiosité relève du registre contrôlé des Secrets.')
  const { item, model, version, owner, quantity, identified, condition, provenance, creator, estimate, estimateSource } = input
  requireThat(await one(db, 'SELECT 1 FROM civil_players WHERE id=$1', [owner]),
    'possession-propriétaire', 'Choisissez un personnage actif.')
  if (creator) requireThat(await one(db, 'SELECT 1 FROM people WHERE id=$1', [creator]),
    'possession-créateur', 'Le créateur doit être un personnage du registre.')
  await db.query(`INSERT INTO possessions(id,model,model_version,stackable,owner,quantity,identified,condition,provenance,
    creator,estimate,estimate_source,estimate_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,
      CASE WHEN $11::int IS NOT NULL THEN statement_timestamp() END)`,
  [item, model, version, stackable, owner, quantity, identified, condition, provenance, creator, estimate, estimateSource])
  await recordMovement(db, 'mint', { ref: input.ref, item, owner, quantity, target: owner, note: fingerprint })
}

export async function makeWorkshopItem(db:Db, input:{id:string;model:string;version:number;person:string;title:string;quantity?:number}) {
  const template=await one<ModelRow>(db,'SELECT * FROM possession_model_versions WHERE model=$1 AND version=$2 AND published_at IS NOT NULL',[input.model,input.version])
  const quantity=input.quantity??1
  const transformed=[43,44,46].includes(itemByModel(input.model)?.number??0)
  requireThat(template && template.legal_status==='licite' && !forbiddenOrdinaryModel(input.model) && (['equipement','prestige','oeuvre','preparation'].includes(template.category)||transformed&&template.category==='composant-mineral') && !template.work && Number.isInteger(quantity)&&quantity>=1&&quantity<=100&&(quantity===1||template.stackable),'atelier','Le résultat doit être un objet ordinaire publié.')
  const record={ref:input.id,item:input.id,model:input.model,version:input.version,owner:input.person,quantity,identified:true,
    condition:'Neuf',provenance:'Fabrication · '+input.title,creator:input.person,estimate:null,estimateSource:null}
  const fingerprint=JSON.stringify({atelier:input.id})
  if(!await minted(db,record,fingerprint)) {
    await insertMint(db,record,template.stackable,fingerprint)
    if(input.model===modelId(5))await db.query("INSERT INTO nexus_gear(possession,kind) VALUES($1,'armure')",[input.id])
  }
}
export async function consumeWorkshopInput(db:Db,input:Hold) {
  const item=await lockItem(db,input.item),hold=await lockHold(db,input)
  requireThat(hold?.state==='active' && item.owner===input.owner && item.status==='active' && item.quantity>=input.quantity,
    'atelier-stock','Cette réservation n’est plus disponible.')
  await releasePossession(db,input)
  if(item.quantity===input.quantity) await db.query("UPDATE possessions SET status='consumed',ownership_revision=ownership_revision+1 WHERE id=$1",[item.id])
  else await db.query('UPDATE possessions SET quantity=quantity-$2,ownership_revision=ownership_revision+1 WHERE id=$1',[item.id,input.quantity])
  await recordMovement(db,'consume',{...input,note:'Matière utilisée en atelier'})
}

function isExplorationComponent(model: ModelRow) {
  const name = model.name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  return ['composant-biologique','composant-mineral'].includes(model.category)
    && model.legal_status === 'licite' && model.transferable && !model.work
    && !/\b(?:nacre|erebium|larmes des anciens)\b/u.test(name)
}

export async function explorationComponent(db: Db, model: string, version: number) {
  const registered = await one<ModelRow>(db,
    'SELECT * FROM possession_model_versions WHERE model=$1 AND version=$2 AND published_at IS NOT NULL',
    [uuid(model), version])
  requireThat(registered && isExplorationComponent(registered), 'exploration-composant',
    'Choisissez un composant ordinaire, licite et publié dans le registre.')
  return registered
}

export async function listExplorationComponents(db: Db) {
  if (!await economyTest(db)) return []
  const registered = await rows<ModelRow>(db, `SELECT * FROM (
    SELECT DISTINCT ON(model) * FROM possession_model_versions WHERE published_at IS NOT NULL ORDER BY model,version DESC
  ) catalogue ORDER BY lower(name),model`)
  return registered.filter(isExplorationComponent).map(({ model: id, version, name }) => ({ id, version, name }))
}

export async function grantExplorationFind(db: Db, find: {
  ref: string; owner: string; model: string; version: number; quantity: number; provenance: string
}): Promise<string> {
  requireThat(await economyTest(db), 'campagne', 'Les découvertes ordinaires sont ouvertes en campagne d’essai.')
  const ref = uuid(find.ref), owner = uuid(find.owner), model = uuid(find.model)
  const quantity = whole(String(find.quantity), 1, 1000000), version = whole(String(find.version), 1, 2147483647)
  const provenance = field({ provenance: find.provenance }, 'provenance', 400)
  const bits = createHash('sha256').update('outreciel:possession:exploration:' + ref).digest()
  bits[6] = (bits[6] & 15) | 128
  bits[8] = (bits[8] & 63) | 128
  const id = bits.subarray(0,16).toString('hex')
  const item = [id.slice(0,8),id.slice(8,12),id.slice(12,16),id.slice(16,20),id.slice(20)].join('-')
  const input = {
    ref, item, model, version, owner, quantity, provenance, identified: true, condition: 'Récolté',
    creator: null, estimate: null, estimateSource: null,
  }
  const fingerprint = JSON.stringify({ source: 'exploration', provenance })
  if (await minted(db, input, fingerprint)) return item
  const template = await explorationComponent(db, model, version)
  requireThat(template.stackable || quantity === 1, 'possession-quantité', 'Cette quantité ne correspond pas au composant.')
  await insertMint(db, input, template.stackable, fingerprint)
  return item
}

async function mintPossession(db: Db, actor: Actor, f: Fields) {
  const item = uuid(f.objet), model = uuid(f.modele), owner = uuid(f.personnage)
  requireThat(!forbiddenOrdinaryModel(model),'possession-modele','Cette référence des Comptoirs est réservée à une procédure exceptionnelle ou différée.')
  const version = whole(f.version, 1, 2147483647), quantity = whole(f.quantite, 1, 1000000)
  const identified = yesNo(f.identifie), condition = field(f, 'condition', 180), provenance = field(f, 'provenance', 400)
  const creator = f.createur?.trim() ? uuid(f.createur.trim()) : null
  const estimate = f.estimation?.trim() ? whole(f.estimation.trim(), 0, 2147483647) : null
  const estimateSource = field(f, 'sourceEstimation', 300, false) || null
  requireThat((estimate === null) === (estimateSource === null), 'possession-estimation',
    'Le montant estimé et sa source doivent être indiqués ensemble.')
  const fingerprint = JSON.stringify({ identified, condition, provenance, creator, estimate, estimateSource })
  const input = { ref: item, item, model, version, owner, quantity, identified, condition, provenance, creator, estimate, estimateSource }
  if (await minted(db, input, fingerprint)) return
  await requireIndividualModule(db, 'possessions')
  await one(db, 'SELECT id FROM possession_models WHERE id=$1 FOR UPDATE', [model])
  const template = await one<ModelRow>(db, `SELECT * FROM possession_model_versions WHERE model=$1
    AND published_at IS NOT NULL ORDER BY version DESC LIMIT 1`, [model])
  requireThat(template?.version === version && (template.stackable || quantity === 1),
    'possession-modèle', 'Choisissez la version publiée courante et une quantité adaptée.')
  await insertMint(db, input, template.stackable, fingerprint)
  await audit(db, actor.id, 'possession.attribuer', item, provenance)
}

export async function possessionAction(db: Db, actor: Actor, f: Fields) {
  await permit(db, actor, 'régie')
  requireThat(await economyTest(db), 'campagne', 'Ce registre est ouvert à la campagne d’essai.')
  if (['créer-modèle', 'sauver-modèle', 'publier-modèle'].includes(f.operation)) return editModel(db, actor, f)
  if (f.operation === 'attribuer') return mintPossession(db, actor, f)

  requireThat(['identifier', 'retirer-objet'].includes(f.operation), 'possession-opération', 'Action du registre inconnue.')
  const item = await lockItem(db, f.objet), reason = field(f, 'motif', 1000)
  requireThat(item.status === 'active' && item.reserved === 0, 'possession-réservation', 'Ce bien est indisponible ou réservé.')
  if (f.operation === 'identifier') {
    if (item.identified) return
    await db.query('UPDATE possessions SET identified=true WHERE id=$1', [item.id])
  } else {
    requireThat(['consumed', 'destroyed'].includes(f.etat), 'possession-état', 'Choisissez l’état final du bien.')
    await db.query('UPDATE possessions SET status=$2 WHERE id=$1', [item.id, f.etat])
  }
  await recordMovement(db, f.operation === 'identifier' ? 'identified' : 'discard', { ref: randomUUID(), item: item.id,
    owner: item.owner, quantity: item.quantity, from: item.owner, note: reason })
  await audit(db, actor.id, 'possession.' + f.operation, item.id, reason)
}

// Trusted callers only, inside the existing serialised campaign transaction.
// A purchase receipt and ledger debit are made atomically by comptoirAction.
export async function mintComptoirPurchase(db:Db,input:{id:string;model:string;version:number;person:string;quantity:number;purchase:string}){
 const c=itemByModel(input.model)
 requireThat(c&&!c.deferred&&!c.exceptional,'comptoir-objet','Cet objet n’est pas en vente ordinaire.')
 const template=await one<ModelRow>(db,'SELECT * FROM possession_model_versions WHERE model=$1 AND version=$2 AND published_at IS NOT NULL',[input.model,input.version])
 requireThat(template&&template.legal_status==='licite'&&!template.work&&Number.isInteger(input.quantity)&&input.quantity>=1&&input.quantity<=1000&&(template.stackable||input.quantity===1),'comptoir-objet','Modèle ou quantité indisponible.')
 const record:Mint={ref:input.purchase,item:input.id,model:input.model,version:input.version,owner:input.person,quantity:input.quantity,identified:true,condition:'Neuf',provenance:'Comptoir impérial · achat '+input.purchase,creator:null,estimate:null,estimateSource:null}
 const fingerprint=JSON.stringify({comptoir:input.purchase})
 if(!await minted(db,record,fingerprint)){
   await insertMint(db,record,template.stackable,fingerprint)
   if(c.number===5)await db.query("INSERT INTO nexus_gear(possession,kind) VALUES($1,'armure')",[input.id])
 }
}
export async function consumeComptoirPreparation(db:Db,ref:string,itemId:string,owner:string){
 const item=await lockItem(db,itemId)
 const c=itemByModel(item.model)
 requireThat(c&&[16,17].includes(c.number)&&item.owner===owner&&item.identified&&item.status==='active'&&item.quantity-item.reserved>=1,'comptoir-potion','Cette préparation n’est pas disponible.')
 if(item.quantity===1)await db.query("UPDATE possessions SET status='consumed',ownership_revision=ownership_revision+1 WHERE id=$1",[item.id])
 else await db.query('UPDATE possessions SET quantity=quantity-1,ownership_revision=ownership_revision+1 WHERE id=$1',[item.id])
 await recordMovement(db,'consume',{ref,item:item.id,owner,quantity:1,from:owner,note:'Préparation utilisée depuis Mon Nexus'})
 return c.number
}

// A legacy may move only an existing, whole, free lot after recognized death.
// All ordinary transfers still require two active characters.
export async function transferEstatePossession(db:Db,a:Actor,input:{ref:string;item:string;owner:string;recipient:string;reason:string}){
 await permit(db,a,'régie')
 const item=await lockItem(db,input.item)
 requireThat(await one(db,'SELECT 1 FROM aura_death_recognitions WHERE person=$1',[input.owner])&&await one(db,'SELECT 1 FROM civil_players WHERE id=$1',[input.recipient]),'succession-personnage','Décès reconnu et héritier actif requis.')
 requireThat(item.owner===input.owner&&eligible(item)&&item.reserved===0&&input.recipient!==input.owner,'succession-bien','Ce lot est indisponible, réservé ou incessible.')
 await db.query('UPDATE possessions SET owner=$2,ownership_revision=ownership_revision+1 WHERE id=$1',[item.id,input.recipient])
 await recordMovement(db,'transfer',{ref:input.ref,item:item.id,owner:item.owner,quantity:item.quantity,received:item.id,from:item.owner,target:input.recipient,note:'Legs reconnu · '+input.reason})
 return item.id
}

// Trusted exceptional-issue workflow. The calling action checks the slot, evidence,
// authority or accepted offer, and any payment in the same campaign transaction.
export async function mintComptoirRing(db:Db,input:{id:string;person:string;title:string;evidence:string;slot:number}){
 const ref=await one(db,'SELECT model,version FROM comptoir_v60_refs WHERE number=6')
 requireThat(ref&&ref.model===modelId(6)&&[1,2,3].includes(input.slot),'anneau-modele','Référence fondatrice indisponible.')
 const template=await one<ModelRow>(db,'SELECT * FROM possession_model_versions WHERE model=$1 AND version=$2 AND published_at IS NOT NULL',[ref.model,ref.version])
 requireThat(template&&template.category==='equipement'&&!template.stackable&&template.legal_status==='licite','anneau-modele','Modèle d’anneau invalide.')
 requireThat(!await one(db,'SELECT 1 FROM comptoir_v60_rings WHERE slot=$1 AND item IS NOT NULL',[input.slot]),'anneau-slot','Cet exemplaire a déjà été émis.')
 const n=Number((await one(db,"SELECT count(*) n FROM nexus_gear WHERE kind='bouclier'"))?.n??0)
 requireThat(n<3,'anneau-plafond','Le registre compte déjà trois champs : rapprochez les objets existants, sans nouvelle création.')
 const record:Mint={ref:input.id,item:input.id,model:ref.model,version:ref.version,owner:input.person,quantity:1,identified:true,condition:'Reconnu',provenance:'Anneau fondateur · '+input.title+' · '+input.evidence.slice(0,200),creator:null,estimate:null,estimateSource:null}
 await insertMint(db,record,false,JSON.stringify({ring:input.slot}))
 await db.query("INSERT INTO nexus_gear(possession,kind) VALUES($1,'bouclier')",[input.id])
 return input.id
}

// Trusted collective sale, within the campaign transaction. The canonical lot and
// reservation persist through the custodian's death; only a settled collective
// sale can release it. Ordinary transferPossession remains unchanged.
export async function transferCompanyPossession(db:Db,input:{asset:string;recipient:string;price:number}){
 const a=await one(db,"SELECT * FROM comptoir_company_assets WHERE id=$1 AND state='sold' AND buyer=$2 AND price=$3",[input.asset,input.recipient,input.price])
 requireThat(a,'collectif-transfert','Vente collective non reconnue.')
 const item=await lockItem(db,a.item),hold=await lockHold(db,{ref:a.id,item:a.item,owner:a.custodian,quantity:a.units})
 requireThat(hold?.state==='active'&&item.owner===a.custodian&&eligible(item)&&item.quantity===a.units&&item.reserved===a.units&&await one(db,'SELECT 1 FROM civil_players WHERE id=$1',[input.recipient]),'collectif-transfert','Le lot collectif n’est plus disponible.')
 await db.query('UPDATE possessions SET owner=$2,ownership_revision=ownership_revision+1 WHERE id=$1',[item.id,input.recipient])
 await db.query("UPDATE possession_reservations SET state='transferred',received_item=$2,recipient=$3,settled_price=$4,settled_at=statement_timestamp() WHERE ref=$1 AND item=$2",[a.id,item.id,input.recipient,input.price])
 await recordMovement(db,'transfer',{ref:a.id,item:item.id,owner:item.owner,quantity:item.quantity,received:item.id,from:item.owner,target:input.recipient,price:input.price,note:'Vente par la compagnie '+a.company})
 return item.id
}

// Trusted only by the Secrets service inside the serialised campaign transaction.
// A controlled issuance receipt is written in that same transaction.
export async function mintSecretItem(db:Db,input:{id:string;model:string;version:number;person:string;reference:string;provenance:string}){
 const o=await one(db,`SELECT 1 FROM secrets_objects o JOIN possession_model_versions v ON (v.model,v.version)=(o.model,o.version)
 WHERE o.model=$1 AND o.version=$2 AND o.state='validated' AND v.published_at IS NOT NULL AND NOT v.stackable AND v.legal_status='licite' AND v.transferable AND v.work IS NULL`,[input.model,input.version])
 requireThat(o,'secrets-emission','Référence de curiosité indisponible.')
 const record:Mint={ref:input.reference,item:input.id,model:input.model,version:input.version,owner:input.person,quantity:1,identified:true,condition:'Ancien',provenance:input.provenance,creator:null,estimate:null,estimateSource:null}
 const fingerprint=JSON.stringify({secretPurchase:input.reference})
 if(!await minted(db,record,fingerprint))await insertMint(db,record,false,fingerprint,true)
}
