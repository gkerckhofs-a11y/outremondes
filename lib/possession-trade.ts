import {localTrade,nearby} from './shop-location'
import {civilPresence} from './civil-travel'
import { randomUUID } from 'node:crypto'
import { audit, field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { available, economyTest, latestCycle, personalAccount, post, type Move } from './economy-ledger'
import { individualModule, requireIndividualModule } from './individual-modules'
import { amount, mayContact, uuid } from './professional'
import {
  listPossessions, listTradeablePossessionModels, releasePossession, reservePossession,
  transferablePossession, transferPossession,
} from './possessions'

const modes = {
  cadeau: 'Cadeau de possession',
  vente: 'Vente de possession',
  troc: 'Troc de possessions',
  'cadeau-crédits': 'Cadeau de crédits',
  demande: 'Demande d’achat',
} as const
const maximum = 2_147_483_647
type Mode = keyof typeof modes
type Visibility = 'privée' | 'publique'
type State = 'ouverte' | 'acceptée' | 'refusée' | 'retirée' | 'expirée'
type Player = { id: string; account: string; house: string; name: string; published: boolean }
type Terms = {
  visibility: Visibility; mode: Mode; recipient: string | null; note: string; item: string | null;
  units: number; credits: number; wanted_model: string | null; wanted_units: number;
}
type Trade = Terms & {
  id: string; sender: string; message: string | null; item_name: string | null; wanted_name: string | null;
  state: State; created_cycle: number; closed_cycle: number | null; closed_by: string | null;
  counter_item: string | null; expires_at: Date; expired: boolean; hidden: boolean;
}
type DeskTrade = Trade & { sender_name: string; recipient_name: string | null; blocked: boolean; parties_active: boolean }

const box = (id: string) => 'séquestre:possession-échange/' + id
const ref = (id: string) => uuid(id).toLowerCase()
const requestsItem = (mode: Mode) => mode === 'troc' || mode === 'demande'

function positive(text: string) {
  const parsed = amount(text, maximum)
  requireThat(parsed > 0, 'montant', 'Choisissez une quantité ou un montant strictement positif.')
  return parsed
}

function parseTerms(f: Fields): Terms {
  requireThat(Object.hasOwn(modes, f.mode), 'échange', 'Choisissez un mode d’échange.')
  const mode = f.mode as Mode
  const visibility = f.visibilite || 'privée'
  requireThat((visibility === 'privée' && mode !== 'demande') ||
    (visibility === 'publique' && (mode === 'vente' || mode === 'demande')),
  'échange', 'Choisissez une vente ou une demande d’achat pour le marché.')
  const note = field(f, 'message', 1200, false)
  requireThat(visibility === 'privée' || !note, 'message', 'Réservez la note à une missive privée.')
  const offersItem = mode !== 'cadeau-crédits' && mode !== 'demande'
  return {
    visibility, mode, note,
    recipient: visibility === 'privée' ? ref(f.destinataire) : null,
    item: offersItem ? ref(f.objet) : null,
    units: offersItem ? positive(f.quantite) : 0,
    credits: mode === 'vente' || mode === 'cadeau-crédits' || mode === 'demande' ? positive(f.credits) : 0,
    wanted_model: requestsItem(mode) ? ref(f.contrepartie) : null,
    wanted_units: requestsItem(mode) ? positive(f.quantite_demandee) : 0,
  }
}

function sameTerms(trade: Trade, expected: Terms) {
  return trade.mode === expected.mode && trade.visibility === expected.visibility &&
    (trade.visibility === 'publique' || trade.recipient === expected.recipient) &&
    trade.item === expected.item && trade.units === expected.units && trade.credits === expected.credits &&
    trade.wanted_model === expected.wanted_model && trade.wanted_units === expected.wanted_units &&
    trade.note === expected.note
}

const participant = (db: Db, person: string) => one<Player>(db,
  'SELECT id,account,house,name,published FROM civil_players WHERE id=$1', [person])
const ownPlayer = (db: Db, account: string) => one<Player>(db,
  'SELECT id,account,house,name,published FROM civil_players WHERE account=$1', [account])

async function missive(db: Db, sender: Player, recipient: Player, title: string, note: string) {
  const id = randomUUID()
  await db.query('INSERT INTO political_messages(id,author,recipient,title,body) VALUES($1,$2,$3,$4,$5)',
    [id, sender.account, recipient.account, title, note])
  await notify(db, recipient.account, 'Une missive avec une pièce jointe d’échange vous attend dans les Correspondances.')
  return id
}

async function creditMovement(db: Db, trade: Pick<Trade, 'id' | 'credits'>, cycle: number,
  step: 'réserver' | 'verser' | 'rendre', from: string, to: string, actor?: string) {
  requireThat(await available(db, from, 'C') >= trade.credits, 'provision', 'Les crédits disponibles sont insuffisants.')
  const move: Move = { asset: 'C', units: trade.credits, from, to }
  await post(db, {
    id: 'possession-échange/' + trade.id + '/' + step,
    cycle, actor, kind: 'possession-échange-' + step, label: 'Échange individuel · ' + step,
    detail: { offer: trade.id, credits: trade.credits, from, to },
  }, [move])
}

async function propose(db: Db, player: Player, cycle: number, id: string, values: Fields, existing?: Trade, attachedMessage?: string): Promise<State> {
  const t = parseTerms(values)
  if (existing) {
    requireThat(!existing.hidden && existing.sender === player.id && existing.created_cycle === cycle && sameTerms(existing, t),
      'référence', 'Cette référence appartient à un autre échange.')
    return existing.state
  }
  await requireIndividualModule(db, 'possessions', cycle)
  const recipient = t.recipient ? await participant(db, t.recipient) : null
  if (t.visibility === 'privée') {
    // Une lettre privée déjà validée par le service de correspondance peut
    // porter un don de crédits, même si la biographie du destinataire est privée.
    // Les autres échanges et les conditions du marché restent inchangés.
    const attachedCredit = Boolean(attachedMessage && t.mode==='cadeau-crédits')
    requireThat(recipient && recipient.id !== player.id && (attachedCredit || recipient.published || (player.house && recipient.house === player.house)) &&
      await mayContact(db, player.id, recipient.id), 'destinataire', 'Ce destinataire est indisponible.')
  } else {
    requireThat(player.published, 'marché', 'Publiez la fiche de votre personnage avant de proposer un échange sur le marché.')
  }
  const holding = t.item ? await transferablePossession(db, player.id, t.item) : null
  requireThat(t.mode === 'demande' || t.visibility === 'privée' || holding?.legalStatus === 'licite',
    'marché', 'Seuls les biens licites peuvent apparaître sur le marché.')
  const wanted = t.wanted_model ? (await listTradeablePossessionModels(db)).find((model) => model.id === t.wanted_model) : null
  requireThat(!t.wanted_model || wanted, 'contrepartie', 'Choisissez une contrepartie licite et disponible au catalogue.')
  if (t.item) {
    await reservePossession(db, { ref: id, item: t.item, owner: player.id, quantity: t.units })
  } else {
    await creditMovement(db, { id, credits: t.credits }, cycle, 'réserver', personalAccount(player.id), box(id), player.account)
  }
  // Only the trusted correspondence workflow may supply an existing private letter.
  // Never create a second message or a second notification for an attached gift.
  const message = attachedMessage ?? (recipient
    ? await missive(db, player, recipient, modes[t.mode], t.note || 'Consultez la pièce jointe pour lire la proposition.')
    : null)
  await db.query(`INSERT INTO possession_trades
    (id,sender,recipient,message,note,visibility,mode,item,item_name,units,credits,wanted_model,wanted_name,wanted_units,created_cycle)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
  [id, player.id, t.recipient, message, t.note, t.visibility, t.mode, t.item, holding?.name ?? null,
    t.units, t.credits, t.wanted_model, wanted?.name ?? null, t.wanted_units, cycle])
  await audit(db, player.account, 'possession-échange.proposer', id)
  return 'ouverte'
}

async function closeTrade(db: Db, trade: Trade, cycle: number, state: 'refusée' | 'retirée' | 'expirée', actor?: Player) {
  if (trade.item) {
    await releasePossession(db, { ref: trade.id, item: trade.item, owner: trade.sender, quantity: trade.units })
  } else {
    await creditMovement(db, trade, cycle, 'rendre', box(trade.id), personalAccount(trade.sender), actor?.account)
  }
  await db.query(`UPDATE possession_trades SET state=$2,closed_cycle=$3,closed_by=$4,closed_at=statement_timestamp()
    WHERE id=$1 AND state='ouverte'`, [trade.id, state, cycle, actor?.id ?? null])
  await audit(db, actor?.account ?? null, 'possession-échange.' + state, trade.id)
  return state
}

async function accept(db: Db, player: Player, trade: Trade, cycle: number, counterItem: string | null) {
  const sender = await participant(db, trade.sender)
  requireThat(sender && !trade.hidden && (trade.visibility === 'privée' || sender.published) &&
    await mayContact(db, trade.sender, player.id), 'destinataire', 'Cet échange est indisponible.')
  if (trade.mode === 'demande') {
    requireThat(player.published && (await listTradeablePossessionModels(db)).some(({ id }) => id === trade.wanted_model),
      'marché', 'Votre fiche et le modèle demandé doivent être publiés pour conclure cet achat.')
  }
  let senderReceived: string | null = null
  let recipientReceived: string | null = null
  if (counterItem) {
    const counter = await transferablePossession(db, player.id, counterItem)
    requireThat(counter.model && counter.model === trade.wanted_model,
      'contrepartie', 'Le bien détenu doit correspondre au modèle demandé.')
    await reservePossession(db, { ref: trade.id, item: counterItem, owner: player.id, quantity: trade.wanted_units })
  }
  if (trade.mode === 'vente') {
    await creditMovement(db, trade, cycle, 'verser', personalAccount(player.id), personalAccount(trade.sender), player.account)
  } else if (trade.mode === 'cadeau-crédits' || trade.mode === 'demande') {
    await creditMovement(db, trade, cycle, 'verser', box(trade.id), personalAccount(player.id), player.account)
  }
  if (trade.item) {
    recipientReceived = await transferPossession(db, { ref: trade.id, item: trade.item, owner: trade.sender,
      quantity: trade.units, recipient: player.id, ...(trade.mode === 'vente' ? { price: trade.credits } : {}) })
  }
  if (counterItem) {
    senderReceived = await transferPossession(db, { ref: trade.id, item: counterItem, owner: player.id,
      quantity: trade.wanted_units, recipient: trade.sender,
      ...(trade.mode === 'demande' ? { price: trade.credits } : {}) })
  }
  const message = trade.message ?? await missive(db, sender, player,
    trade.mode === 'demande' ? 'Achat individuel conclu' : 'Vente individuelle conclue',
    'Consultez la pièce jointe pour retrouver le reçu de cet échange.')
  await db.query(`UPDATE possession_trades SET state='acceptée',recipient=$2,message=$3,closed_cycle=$4,closed_by=$2,
    closed_at=statement_timestamp(),counter_item=$5,received_item=$6,sender_received_item=$7 WHERE id=$1 AND state='ouverte'`,
  [trade.id, player.id, message, cycle, counterItem, recipientReceived, senderReceived])
  await notify(db, sender.account, 'Votre échange individuel a été accepté.')
  await audit(db, player.account, 'possession-échange.acceptée', trade.id)
  return 'acceptée' as const
}

const tradeSelect = `SELECT t.*,t.expires_at<=statement_timestamp() AS expired,coalesce(m.hidden,false) AS hidden
  FROM possession_trades t LEFT JOIN political_messages m ON m.id=t.message`

// Called inside the same campaign transaction as insertion of the private letter.
export async function attachCreditGift(db: Db, a: Actor, message: string, recipient: string, credits: number) {
  requireThat(await economyTest(db), 'campagne', 'Les dons de crédits ne sont pas ouverts dans cette campagne.')
  const sender = await ownPlayer(db, a.id), target = await participant(db, recipient)
  requireThat(sender && target && sender.id!==target.id, 'destinataire', 'Ce destinataire est indisponible.')
  const letter = await one(db,'SELECT author,recipient,hidden FROM political_messages WHERE id=$1',[message])
  requireThat(letter && !letter.hidden && letter.author===sender.account && letter.recipient===target.account,
    'échange', 'Cette missive ne correspond pas au don.')
  const cycle = await latestCycle(db)
  requireThat(cycle?.trading,'cycle','Les dons de crédits sont fermés pour le moment.')
  // Reuse the existing escrow, expiry, consent and immutable trade records.
  return propose(db,sender,cycle.number,ref(message),{
    mode:'cadeau-crédits',visibilite:'privée',destinataire:target.id,credits:String(credits)
  },undefined,message)
}

export async function possessionTradeAction(db: Db, a: Actor, f: Fields): Promise<State> {
  requireThat(await economyTest(db), 'campagne', 'Les échanges de possessions sont réservés à l’essai.')
  const player = await ownPlayer(db, a.id)
  requireThat(player, 'personnage', 'Un personnage actif est nécessaire.')
  const id = ref(f.id), requestedCycle = positive(f.cycle)
  const trade = await one<Trade>(db, tradeSelect + ' WHERE t.id=$1 FOR UPDATE OF t', [id])
  if (f.operation === 'proposer') return propose(db, player, requestedCycle, id, f, trade)
  const outcome = f.operation === 'accepter' ? 'acceptée' : f.operation === 'refuser' ? 'refusée'
    : f.operation === 'retirer' ? 'retirée' : null
  requireThat(outcome && trade, 'échange', 'Cet échange est indisponible.')
  requireThat(outcome === 'retirée' ? trade.sender === player.id :
    outcome === 'refusée' ? trade.visibility === 'privée' && trade.recipient === player.id :
      trade.sender !== player.id && (trade.recipient === player.id || trade.visibility === 'publique' && trade.recipient === null),
  'échange', 'Cet échange est indisponible.')
  const counterItem = outcome === 'acceptée' && requestsItem(trade.mode) ? ref(f.objet) : null
  if (trade.state === outcome && trade.closed_by === player.id && trade.closed_cycle === requestedCycle &&
    (outcome !== 'acceptée' || trade.counter_item === counterItem)) return trade.state
  requireThat(trade.state === 'ouverte', 'échange', 'Cet échange est clos.')
  const current = await latestCycle(db)
  requireThat(current?.trading && current.number === requestedCycle, 'cycle', 'Rechargez le cycle courant avant de traiter cet échange.')
  if (trade.expired) return closeTrade(db, trade, current.number, 'expirée')
  if (outcome !== 'acceptée') return closeTrade(db, trade, current.number, outcome, player)
  if(trade.visibility==='publique') requireThat(await localTrade(db,player.id,trade.id),'commerce-distance','Rejoignez la planète de cette enseigne pour accepter son offre.')
  return accept(db, player, trade, current.number, counterItem)
}

export async function expirePossessionTrades(db: Db, cycle: number) {
  if (!await economyTest(db) || !await one(db, `SELECT 1 FROM eco_cycles WHERE number=$1 AND state<>'publié'
    AND number=(SELECT max(number) FROM eco_cycles)`, [cycle])) return 0
  const expired = await rows<Trade>(db, tradeSelect + ` WHERE t.state='ouverte' AND t.expires_at<=statement_timestamp()
    ORDER BY t.expires_at,t.id FOR UPDATE OF t`)
  for (const trade of expired) await closeTrade(db, trade, cycle, 'expirée')
  return expired.length
}

export async function possessionTradeDesk(db: Db, a: Actor, selectedId?: string) {
  if (!await economyTest(db)) return null
  const player = await ownPlayer(db, a.id), current = await latestCycle(db)
  if (!player || !current) return null
  const cycle: number = current.number
  const canOffer = Boolean(await individualModule(db, 'possessions', cycle))
  const creditsAvailable = await available(db, personalAccount(player.id), 'C')
  const holdings = await listPossessions(db, player.id)
  const tradeModels = await listTradeablePossessionModels(db)
  const licitModels = new Set(tradeModels.map(({ id }) => id))
  const contacts = canOffer ? await rows<{ id: string; name: string }>(db, `SELECT p.id,p.name FROM civil_players p
    WHERE p.id<>$1 AND (p.published OR p.house=$2) AND NOT EXISTS(SELECT 1 FROM social_blocks b
      WHERE (b.owner=$3 AND b.contact=p.account) OR (b.contact=$3 AND b.owner=p.account)) ORDER BY p.name,p.id`,
  [player.id, player.house, a.id]) : []
  const presence=await civilPresence(db,player.id)
  const trades = await rows<DeskTrade & {world:string|null}>(db, `SELECT t.*,
    (SELECT shop.world FROM comptoir_shop_offers l JOIN comptoir_shops shop ON shop.id=l.shop WHERE l.offer=t.id) world,t.expires_at<=statement_timestamp() AS expired,
    coalesce(m.hidden,false) AS hidden,coalesce(nullif(s.sheet->>'nom',''),'Personnage') AS sender_name,
    nullif(r.sheet->>'nom','') AS recipient_name,
    EXISTS(SELECT 1 FROM social_blocks b WHERE (b.owner=s.account AND b.contact=coalesce(r.account,$2))
      OR (b.contact=s.account AND b.owner=coalesce(r.account,$2))) AS blocked,
    sp.id IS NOT NULL AND (t.recipient IS NULL OR rp.id IS NOT NULL) AS parties_active
    FROM possession_trades t JOIN people s ON s.id=t.sender LEFT JOIN people r ON r.id=t.recipient
    LEFT JOIN civil_players sp ON sp.id=t.sender LEFT JOIN civil_players rp ON rp.id=t.recipient
    LEFT JOIN political_messages m ON m.id=t.message
    WHERE t.sender=$1 OR t.recipient=$1 OR (t.visibility='publique' AND t.state='ouverte'
      AND t.expires_at>statement_timestamp() AND sp.published AND (t.mode='demande' OR EXISTS(
        SELECT 1 FROM possessions i JOIN possession_model_versions v
          ON v.model=i.model AND v.version=i.model_version
        WHERE i.id=t.item AND i.owner=t.sender AND i.identified AND i.status='active'
          AND v.legal_status='licite' AND v.transferable
      )) AND NOT EXISTS(SELECT 1 FROM social_blocks b
        WHERE (b.owner=s.account AND b.contact=$2) OR (b.contact=s.account AND b.owner=$2)))
    ORDER BY (t.id::text=$3) DESC,t.created_at DESC,t.id`, [player.id, a.id, selectedId || ''])
  const view = (trade: DeskTrade) => {
    const role = trade.sender === player.id ? 'envoyée' : trade.recipient === player.id ? 'reçue' : 'publique'
    const pending = trade.state === 'ouverte'
    const concealed = trade.hidden
    const canSupply = trade.mode !== 'demande' || Boolean(player.published && trade.wanted_model &&
      licitModels.has(trade.wanted_model) && holdings.some((item) =>
        item.canTransfer && item.model === trade.wanted_model && item.available >= trade.wanted_units))
    return {
      id: trade.id, mode: concealed ? null : trade.mode, visibility: trade.visibility, role,
      state: pending && trade.expired ? 'expirée' as const : trade.state,
      title: concealed ? 'Missive masquée' : modes[trade.mode],
      senderName: concealed || role === 'publique' ? null : trade.sender_name,
      recipientName: concealed || role === 'publique' ? null : trade.recipient_name,
      notes: concealed || role === 'publique' ? '' : trade.note,
      units: concealed ? 0 : trade.units, credits: concealed ? 0 : trade.credits,
      itemName: concealed ? null : trade.item_name, wantedName: concealed ? null : trade.wanted_name,
      wantedModel: concealed ? null : trade.wanted_model, wantedUnits: concealed ? 0 : trade.wanted_units,
      expiresAt: trade.expires_at, messageId: concealed || role === 'publique' ? null : trade.message,
      canAccept: pending && Boolean(current.trading) && !trade.expired && role !== 'envoyée' &&
        !concealed && !trade.blocked && trade.parties_active && canSupply && (trade.mode !== 'vente' || creditsAvailable >= trade.credits),
      canRefuse: pending && Boolean(current.trading) && role === 'reçue' && trade.visibility === 'privée',
      canWithdraw: pending && Boolean(current.trading) && role === 'envoyée',
    } as const
  }
  const cards = trades.filter((trade) => trade.sender === player.id || trade.recipient === player.id ||
    (nearby(trade.world,presence.world) && (trade.mode !== 'demande' || Boolean(trade.wanted_model && licitModels.has(trade.wanted_model))))).map(view)
  return {
    cycle, canOffer, canListPublic: canOffer && player.published, contacts, holdings,
    models: canOffer ? tradeModels : [],
    creditsAvailable,
    offers: cards.filter((offer) => offer.role !== 'publique'),
    publicOffers: cards.filter((offer) => offer.role === 'publique'),
  }
}
