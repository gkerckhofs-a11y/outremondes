import { audit, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { civilPresence } from './civil-travel'
import { economyTest } from './economy-ledger'
import { explorationSiteForActor, listExplorationSites } from './exploration-sites'
import { individualModule } from './individual-modules'
import { activityPointPrices, activityPoints, reserveActivitySlots, settleActivitySlots } from './individual-pa'
import { grantExplorationFind } from './possessions'
import { mayContact } from './professional'
import { auraEnabled } from './aura'

const deskPath = '/jeu/exploration'
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const detailPath = (id: string) => deskPath + '?expedition=' + id
const expeditionColumns = `e.id,e.person,e.site,e.site_version,e.world,e.title,e.cycle,e.pa_cost,e.aura_free,
  e.state,e.revision,e.step,f.name AS world_name`
type State = 'active' | 'terminée' | 'abandonnée'
type Expedition = { id: string; person: string; site: string; site_version: number; world: string; title: string;
  cycle: number; pa_cost: number; aura_free: boolean; state: State; revision: number; step: number; world_name: string }
type GamePerson = { id: string; house: string; profession: string | null }
type Chosen = { step: number; revision: number; choice: 'a' | 'b'; label: string; outcome: string;
  item: string | null; quantity: number | null; current_owner: string | null }

function identifier(input: string | undefined) {
  requireThat(input && uuidPattern.test(input), 'expédition-référence', 'Cette expédition est indisponible.')
  return input.toLowerCase()
}

function positiveInt(input: string | undefined) {
  const parsed = Number(input)
  requireThat(input && /^\d+$/.test(input) && Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 2147483647,
    'expédition-version', 'Rechargez le carnet ou le site avant de confirmer.')
  return parsed
}

const character = (db: Db, account: string) => one<GamePerson>(db,
  'SELECT id,house,profession FROM pro_players WHERE account=$1', [account])

async function opening(db: Db, cycle?: number) {
  const flag = await individualModule(db, 'exploration', cycle)
  if (!flag) return null
  if (!await individualModule(db, 'possessions', flag.cycle)) return null
  if (await auraEnabled(db)) return { cycle: flag.cycle, cost: 0, auraFree: true }
  const prices = await activityPointPrices(db, flag.cycle)
  return prices ? { cycle: flag.cycle, cost: prices.exploration, auraFree: false } : null
}

function summary(e: Expedition, shared: boolean) {
  return { id: e.id, title: e.title, world: e.world, worldName: e.world_name, cycle: e.cycle,
    state: e.state, revision: e.revision, step: e.step, cost: e.pa_cost, auraFree: e.aura_free, shared }
}

async function assignments(db: Db, actor: Actor, person: GamePerson) {
  return rows<Expedition>(db, `SELECT ${expeditionColumns} FROM individual_expeditions e JOIN fiefs f ON f.id=e.world
    WHERE e.person=$1 OR EXISTS(SELECT 1 FROM individual_expedition_shares s JOIN people source ON source.id=e.person
      WHERE s.expedition=e.id AND s.person=$1 AND s.revoked_at IS NULL AND NOT EXISTS(SELECT 1 FROM social_blocks b
        WHERE (b.owner=$2 AND b.contact=source.account) OR (b.owner=source.account AND b.contact=$2)))
    ORDER BY (e.state='active') DESC,e.started_at DESC,e.id LIMIT 100`, [person.id, actor.id])
}

export async function explorationDesk(db: Db, a: Actor) {
  const person = await economyTest(db) ? await character(db, a.id) : null
  if (!person) return null
  const [presence, config, past] = await Promise.all([
    civilPresence(db, person.id), opening(db), assignments(db, a, person),
  ])
  const world = presence.world
  const planet = world ? await one<{ name: string }>(db, 'SELECT name FROM fiefs WHERE id=$1', [world]) : null
  const canExplore = person.profession === 'EXPLORATEUR'
  const [points, authored, live] = await Promise.all([
    config && !config.auraFree ? activityPoints(db, config.cycle, person.id) : null,
    world && !presence.enRoute && canExplore ? listExplorationSites(db, a, world) : [],
    one(db, "SELECT 1 FROM individual_expeditions WHERE person=$1 AND state='active'", [person.id]),
  ])
  const activity = config && authored.length ? await rows<{ site: string; entries: number; visited: boolean }>(db, `SELECT
    site,count(*)::int AS entries,bool_or(person=$2) AS visited FROM individual_expeditions
    WHERE cycle=$1 AND site=ANY($3::uuid[]) GROUP BY site`, [config.cycle, person.id, authored.map(site => site.id)]) : []
  const occupancy = new Map(activity.map(site => [site.site, site]))
  const freeUsed = config?.auraFree && await one(db,
    'SELECT 1 FROM individual_expeditions WHERE person=$1 AND cycle=$2', [person.id, config.cycle])
  const sites = authored.map(site => {
    const used = occupancy.get(site.id)
    const reason = !config ? 'Les départs d’expédition sont fermés pour ce cycle.' :
      !site.mayEnter ? 'Ce site demande une autorisation de prospection.' :
      live ? 'Une expédition est déjà en cours.' :
      freeUsed ? 'Vous avez déjà engagé votre exploration personnelle de ce cycle.' :
      used?.visited ? 'Vous avez déjà engagé une expédition sur ce site pendant ce cycle.' :
      (used?.entries ?? 0) >= site.capacity ? 'Le quota d’expéditions est atteint pour ce cycle.' :
      !config.auraFree && (!points || points.available < config.cost) ? 'Le budget de PA disponible ne couvre pas ce départ.' : null
    return { ...site, canStart: reason === null, reason }
  })
  return { enabled: !!config, auraFree: config?.auraFree ?? false, canExplore, world, worldName: planet?.name ?? null, enRoute: presence.enRoute,
    cycle: config?.cycle ?? null, cost: config?.cost ?? null, available: points?.available ?? null, sites,
    expeditions: past.map(e => summary(e, e.person !== person.id)) }
}

async function authorizedDetail(db: Db, a: Actor, person: GamePerson, id: string) {
  return one<Expedition>(db, `SELECT ${expeditionColumns} FROM individual_expeditions e JOIN fiefs f ON f.id=e.world
    WHERE e.id=$1 AND (e.person=$2 OR EXISTS(SELECT 1 FROM individual_expedition_shares s JOIN people source ON source.id=e.person
      WHERE s.expedition=e.id AND s.person=$2 AND s.revoked_at IS NULL AND NOT EXISTS(SELECT 1 FROM social_blocks b
        WHERE (b.owner=$3 AND b.contact=source.account) OR (b.owner=source.account AND b.contact=$3))))`, [id, person.id, a.id])
}

export async function explorationDetail(db: Db, a: Actor, id: string) {
  if (!uuidPattern.test(id) || !await economyTest(db)) return null
  const person = await character(db, a.id)
  if (!person) return null
  const expedition = await authorizedDetail(db, a, person, id)
  if (!expedition) return null

  const isOwner = expedition.person === person.id
  const active = isOwner && expedition.state === 'active'
  const canShare = isOwner && expedition.state === 'terminée'
  const [chosen, presence, source, recipients, shares] = await Promise.all([
    rows<Chosen>(db, `SELECT c.step,c.revision,c.choice,c.label,c.outcome,c.item,c.quantity,p.owner AS current_owner
      FROM individual_expedition_choices c LEFT JOIN possessions p ON p.id=c.item
      WHERE c.expedition=$1 ORDER BY c.step`, [id]),
    active ? civilPresence(db, person.id) : null,
    active && person.profession === 'EXPLORATEUR'
      ? explorationSiteForActor(db, a, expedition.site, expedition.site_version) : null,
    canShare ? rows<{ id: string; name: string }>(db, `SELECT p.id,p.name FROM pro_players p
      WHERE p.id<>$1 AND (p.published OR p.house=$2) AND NOT EXISTS(SELECT 1 FROM social_blocks b
        WHERE (b.owner=$3 AND b.contact=p.account) OR (b.owner=p.account AND b.contact=$3))
      ORDER BY lower(p.name),p.id`, [person.id, person.house, a.id]) : [],
    canShare ? rows<{ person: string; name: string }>(db, `SELECT s.person,p.sheet->>'nom' AS name
      FROM individual_expedition_shares s JOIN people p ON p.id=s.person
      WHERE s.expedition=$1 AND s.revoked_at IS NULL ORDER BY lower(p.sheet->>'nom'),p.id`, [id]) : [],
  ])
  const stage = presence?.world === expedition.world && !presence.enRoute && source?.world === expedition.world
    ? source.steps[expedition.step] : null
  return { ...summary(expedition, !isOwner), isOwner, canAbandon: active, canShare, canChoose: !!stage,
    prompt: stage?.prompt ?? null, choices: stage?.choices.map(({ id, label }) => ({ id, label })) ?? [],
    results: chosen.map(({ step, label, outcome }) => ({ step, label, outcome })),
    finds: chosen.flatMap(c => c.item && c.quantity
      ? [{ item: isOwner && c.current_owner === person.id ? c.item : null, quantity: c.quantity }] : []),
    recipients, shares }
}

async function atWorld(db: Db, person: string, world: string) {
  const presence = await civilPresence(db, person)
  requireThat(!presence.enRoute && presence.world === world,
    'expédition-localisation', 'Le personnage doit être présent sur le monde du site et hors transit.')
}

async function start(db: Db, a: Actor, person: GamePerson, id: string, f: Fields) {
  const siteId = identifier(f.site), version = positiveInt(f.version), cycle = positiveInt(f.cycle)
  const existing = await one<Expedition>(db, 'SELECT * FROM individual_expeditions WHERE id=$1 FOR UPDATE', [id])
  if (existing) {
    requireThat(existing.person === person.id && existing.site === siteId && existing.site_version === version && existing.cycle === cycle,
      'expédition-référence', 'Cette référence appartient à une autre expédition.')
    return detailPath(id)
  }
  requireThat(person.profession === 'EXPLORATEUR', 'expédition-métier', 'Ce départ est réservé au métier d’Explorateur.')
  const terms = await opening(db, cycle)
  requireThat(terms, 'expédition-cycle', 'Les expéditions et le registre des possessions doivent être ouverts pour ce cycle.')

  await one(db, 'SELECT 1 FROM people WHERE id=$1 FOR UPDATE', [person.id])
  await one(db, 'SELECT 1 FROM exploration_sites WHERE id=$1 FOR UPDATE', [siteId])
  const site = await explorationSiteForActor(db, a, siteId)
  requireThat(site && site.version === version, 'expédition-site', 'Ce site ou cette version n’est pas accessible à votre personnage.')
  await atWorld(db, person.id, site.world)
  requireThat(!await one(db, "SELECT 1 FROM individual_expeditions WHERE person=$1 AND state='active'", [person.id]),
    'expédition-en-cours', 'Terminez ou abandonnez d’abord votre expédition en cours.')
  if (terms.auraFree) requireThat(!await one(db,
    'SELECT 1 FROM individual_expeditions WHERE person=$1 AND cycle=$2', [person.id, cycle]),
    'expédition-quotas', 'Une seule exploration personnelle est possible par cycle.')
  const usage = await one<{ entries: number; visited: boolean }>(db, `SELECT count(*)::int AS entries,
    bool_or(person=$2) AS visited FROM individual_expeditions WHERE site=$1 AND cycle=$3`, [siteId, person.id, cycle])
  requireThat(!usage?.visited, 'expédition-quotas', 'Vous avez déjà engagé une expédition sur ce site pendant ce cycle.')
  requireThat((usage?.entries ?? 0) < site.capacity, 'expédition-quotas', 'Le quota du site est atteint pour ce cycle.')

  if (!terms.auraFree) {
    requireThat(await reserveActivitySlots(db, cycle, [person.id], 'exploration', id),
      'expédition-cycle', 'Les points d’activité ne sont plus disponibles sur ce cycle.')
    await settleActivitySlots(db, cycle, 'exploration', id, true)
  }
  await db.query(`INSERT INTO individual_expeditions(id,person,site,site_version,world,title,cycle,pa_cost,aura_free)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [id, person.id, siteId, version, site.world, site.title, cycle, terms.cost, terms.auraFree])
  await audit(db, a.id, 'expédition.partir', id)
  return detailPath(id)
}

async function choose(db: Db, a: Actor, person: GamePerson, e: Expedition, f: Fields) {
  const revision = positiveInt(f.version), choice = f.choix
  requireThat(choice === 'a' || choice === 'b', 'expédition-choix', 'Choisissez une option de cette étape.')
  const prior = await one<Pick<Chosen, 'choice'>>(db, 'SELECT choice FROM individual_expedition_choices WHERE expedition=$1 AND revision=$2',
    [e.id, revision])
  if (prior) {
    requireThat(prior.choice === choice, 'expédition-version', 'Un autre choix a déjà été pris pour cette étape.')
    return
  }
  requireThat(e.state === 'active' && e.revision === revision, 'expédition-version', 'Rechargez l’étape en cours avant de confirmer.')
  requireThat(person.profession === 'EXPLORATEUR', 'expédition-métier', 'Ce carnet demande un Explorateur actif pour poursuivre.')
  await atWorld(db, person.id, e.world)
  const site = await explorationSiteForActor(db, a, e.site, e.site_version)
  requireThat(site?.world === e.world, 'expédition-site', 'Votre personnage ne dispose plus des autorisations nécessaires pour avancer.')
  const found = site.steps[e.step]?.choices.find(c => c.id === choice)
  requireThat(found, 'expédition-choix', 'Ce choix est indisponible pour cette étape.')
  const isFinal = e.step === 1
  const model = isFinal ? found.model : undefined
  const quantity = model ? found.quantity : undefined
  let item: string | null = null
  if (model) {
    requireThat(quantity && Number.isInteger(quantity) && quantity > 0 && quantity <= 10,
      'expédition-collecte', 'La quantité prévue par ce site est indisponible.')
    item = await grantExplorationFind(db, { ref: e.id, owner: person.id, model: model.id, version: model.version,
      quantity, provenance: 'Collecte lors d’une expédition' })
  }
  await db.query(`INSERT INTO individual_expedition_choices(expedition,step,revision,choice,label,outcome,item,quantity)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [e.id, e.step, revision, choice, found.label, found.outcome, item, quantity ?? null])
  await db.query(`UPDATE individual_expeditions SET step=step+1,revision=revision+1,
    state=CASE WHEN $2 THEN 'terminée' ELSE state END,
    ended_at=CASE WHEN $2 THEN statement_timestamp() ELSE ended_at END WHERE id=$1`, [e.id, isFinal])
  await audit(db, a.id, isFinal ? 'expédition.terminer' : 'expédition.étape', e.id)
}

async function share(db: Db, a: Actor, person: GamePerson, e: Expedition, f: Fields) {
  requireThat(e.state === 'terminée', 'expédition-partage', 'Seul un carnet terminé peut être partagé.')
  const other = identifier(f.destinataire)
  requireThat(other !== person.id, 'expédition-partage', 'Choisissez un autre personnage.')
  if (f.operation === 'retirer-partage') {
    const updated = await one(db, `UPDATE individual_expedition_shares SET revoked_at=statement_timestamp()
      WHERE expedition=$1 AND person=$2 AND revoked_at IS NULL RETURNING expedition`, [e.id, other])
    if (updated) await audit(db, a.id, 'expédition.retirer-partage', e.id)
    return
  }
  const recipient = await one<{ account: string }>(db, 'SELECT account FROM pro_players WHERE id=$1 AND (published OR house=$2)',
    [other, person.house])
  requireThat(recipient && await mayContact(db, person.id, other), 'expédition-partage', 'Ce destinataire est indisponible.')
  const granted = await one(db, `INSERT INTO individual_expedition_shares(expedition,person) VALUES($1,$2)
    ON CONFLICT(expedition,person) DO UPDATE SET granted_at=statement_timestamp(),revoked_at=NULL
    WHERE individual_expedition_shares.revoked_at IS NOT NULL RETURNING expedition`, [e.id, other])
  if (granted) {
    await notify(db, recipient.account, 'Un carnet vous a été confié dans les expéditions.')
    await audit(db, a.id, 'expédition.partager', e.id)
  }
}

export async function explorationAction(db: Db, a: Actor, f: Fields) {
  requireThat(await economyTest(db), 'campagne', 'Les expéditions sont réservées au pilote d’essai.')
  const person = await character(db, a.id), id = identifier(f.id)
  requireThat(person, 'expédition-personnage', 'Un personnage actif est nécessaire.')
  if (f.operation === 'partir') return start(db, a, person, id, f)
  const e = await one<Expedition>(db, 'SELECT * FROM individual_expeditions WHERE id=$1 AND person=$2 FOR UPDATE', [id, person.id])
  requireThat(e, 'expédition-référence', 'Cette expédition est indisponible.')
  if (f.operation === 'choisir') await choose(db, a, person, e, f)
  else if (f.operation === 'abandonner') {
    const revision = positiveInt(f.version)
    if (e.state === 'abandonnée' && e.revision === revision + 1) return detailPath(id)
    requireThat(e.state === 'active' && e.revision === revision, 'expédition-version', 'Rechargez le carnet avant de confirmer.')
    await db.query(`UPDATE individual_expeditions SET state='abandonnée',revision=revision+1,ended_at=statement_timestamp()
      WHERE id=$1`, [id])
    await audit(db, a.id, 'expédition.abandonner', id)
  } else {
    requireThat(f.operation === 'partager' || f.operation === 'retirer-partage', 'expédition-opération', 'Action d’expédition inconnue.')
    await share(db, a, person, e, f)
  }
  return detailPath(id)
}
