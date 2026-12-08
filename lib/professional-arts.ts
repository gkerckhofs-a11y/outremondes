import { majorAchievementRates, recordMajorAchievement } from './major-achievements'
import { field, one, requireThat, rows, type Db, type Fields } from './db'
import { auraEnabled, reserveAura, resolveAura } from './aura'
import { economyTest, openForOrders } from './economy-ledger'
import { pilotPremium } from './premium'
import { finishSlots, profile, reserveSlot, uuid, type Professional } from './professional'
async function dynasty(db: Db, house: string) {
  const x = await one(db, `WITH RECURSIVE line(id,parent,seen) AS (
    SELECT id,overlord,ARRAY[id] FROM houses WHERE id=$1 UNION ALL SELECT h.id,h.overlord,l.seen||h.id FROM line l
    JOIN houses h ON h.id=l.parent WHERE NOT h.id=ANY(l.seen)) SELECT id FROM line WHERE parent IS NULL`, [house])
  return x?.id as string | undefined
}
export const artRights = (p: Professional) => p.skills.includes('ARTS') || p.skills.includes('CHRONIQUE')
export async function representsHouse(db: Db, person: string, house: string) {
  return Boolean(await one(db, `SELECT 1 FROM titles t JOIN pro_players p ON p.id=t.person AND p.house=t.house
    WHERE t.person=$1 AND t.house=$2 AND t.ended_at IS NULL`, [person, house]))
}
async function targetHouse(db: Db, kind: string, target: string) {
  if (kind === 'personnage')
    return (await profile(db, uuid(target)))?.house
  return (await one(db, "SELECT id FROM houses WHERE id=$1 AND state IN ('reconnu','historique')", [target]))?.id
}
async function independent(db: Db, person: string, house: string, piece: Record<string, any>) {
  const author = await profile(db, piece.author), target = await targetHouse(db, piece.target_kind, piece.target)
  if (!author || !target || person === author.id || piece.target_kind === 'personnage' && person === piece.target || !await representsHouse(db, person, house))
    return
  const roots = [await dynasty(db, house), await dynasty(db, author.house), await dynasty(db, target)]
  return roots.every(Boolean) && roots[0] !== roots[1] && roots[0] !== roots[2] ? roots[0] : undefined
}
async function guildRecognition(db: Db, person: string, guild: string, piece: Record<string, any>) {
  const voter = await profile(db, person), author = await profile(db, piece.author), target = await targetHouse(db, piece.target_kind, piece.target)
  if (!voter || !author || !target || person === author.id || piece.target === person)
    return
  const seat = await one(db, "SELECT 1 FROM political_seats WHERE seat=$1 AND holder=$2 AND chamber='guildes'", [guild, voter.account])
  if (!seat || voter.house === target || voter.house === author.house || await one(db, `SELECT 1 FROM pro_affiliations WHERE guild=$1 AND principal AND state='active'
    AND (person=$2 OR person::text=$3)`, [guild, author.id, piece.target]))
    return
  const director = await representsHouse(db, person, voter.house) ? await dynasty(db, voter.house) : undefined
  if (director && (director === await dynasty(db, author.house) || director === await dynasty(db, target)))
    return
  return director || 'guilde:' + guild
}
const auraCode = 'oeuvre-prestige'
export async function artAuraPrice(db: Db) {
  if (!await auraEnabled(db)) return null
  return { terms: await economyTest(db) ? await one<{points: number; version: string}>(db,
    'SELECT points,version FROM aura_action_policies WHERE enabled AND code=$1', [auraCode]) : undefined }
}

async function releaseArtAura(db: Db, reservation: string) {
  await db.query("UPDATE aura_reservations SET state='released',resolved_at=now() WHERE reference=$1 AND state='reserved'", [reservation])
}

export async function arts(db: Db, p: Professional, f: Fields) {
  const n = await openForOrders(db, Number(f.cycle)), id = uuid(f.id)
  const piece = await one(db, `SELECT p.*,d.reservation FROM pro_art p LEFT JOIN art_aura_funding_v51 d ON d.piece=p.id
    WHERE p.id=$1 AND p.cycle=$2`, [id, n])
  if (f.operation === 'présenter-œuvre') {
    const [work, edition] = field(f, 'edition', 90).split('/'), kind = f.sujet_type, target = field(f, 'sujet', 130), effect = Number(f.effet)
    const source = await one(db, `SELECT e.work FROM editions e JOIN works w ON w.id=e.work WHERE e.work=$1 AND e.version=$2 AND e.author=$3
      AND w.category IN ('Complainte','Article artistique','Gazette') AND NOT w.hidden`, [uuid(work), Number(edition), p.account])
    requireThat(source && artRights(p) && f.partage === 'oui' && ['personnage', 'maison'].includes(kind) && [-1, 1].includes(effect), 'œuvre', 'Une version de votre œuvre, une compétence artistique et votre accord de diffusion sont requis.')
    requireThat(await targetHouse(db, kind, target) && (kind === 'personnage' ? await one(db, 'SELECT 1 FROM pro_players WHERE id=$1 AND (published OR house=$2)', [target, p.house]) : await one(db, "SELECT 1 FROM houses WHERE id=$1 AND (listed OR state='historique' OR id=$2)", [target, p.house])), 'sujet', 'Ce sujet est indisponible.')
    const context = field(f, 'fait', 700)
    if (piece) {
      requireThat(piece.author === p.id && piece.work === work && piece.edition === Number(edition) && piece.target_kind === kind && piece.target === target && piece.effect === effect && piece.context === context, 'œuvre', 'Référence déjà utilisée.')
      return
    }
    requireThat(!await one(db, "SELECT 1 FROM pro_art WHERE work=$1 AND cycle=$2 AND state<>'retirée'", [work, n]), 'œuvre', 'Cette œuvre est déjà présentée ce cycle.')
    const price = await artAuraPrice(db), terms = price?.terms
    if (price) {
      requireThat(terms, 'aura-barème', 'L’effet de prestige attend l’ouverture de son barème d’Aura.')
      requireThat(f.aura_accord === 'oui' && f.aura_version === terms.version && f.aura_points === String(terms.points),
        'aura_consentement', 'Relisez le coût et confirmez la réservation pour cette œuvre.')
      requireThat(await pilotPremium(db, 'individuel', p.account, n), 'premium_individuel', 'Cette activité requiert le droit individuel pour ce cycle.')
    } else {
      await reserveSlot(db, n, [p.id], 'œuvre', id)
    }
    await db.query('INSERT INTO pro_art(id,cycle,author,work,edition,target_kind,target,effect,context) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)', [id, n, p.id, work, Number(edition), kind, target, effect, context])
    if (terms) {
      const reservation = 'oeuvre/' + id
      await reserveAura(db, { id: p.account, elevated: false }, p.id, terms.points, auraCode, reservation)
      await db.query('INSERT INTO art_aura_funding_v51 VALUES($1,$2,$3)', [id, reservation, terms.version])
    }
    return
  }
  requireThat(piece && piece.state === 'présentée', 'œuvre', 'Présentation indisponible.')
  if (f.operation === 'retirer-œuvre') {
    requireThat(piece.author === p.id, 'œuvre', 'L’auteur peut retirer sa présentation.')
    await db.query("UPDATE pro_art SET state='retirée' WHERE id=$1", [id])
    await db.query('DELETE FROM pro_art_votes WHERE piece=$1', [id])
    await db.query('DELETE FROM pro_art_guild_votes WHERE piece=$1', [id])
    if (piece.reservation) await releaseArtAura(db, piece.reservation)
    await finishSlots(db, n, 'œuvre', id, false)
    return
  }
  if (f.operation === 'avis-culturel-guilde' || f.operation === 'retirer-avis-guilde') {
    const guild = f.guilde, prior = await one(db, 'SELECT * FROM pro_art_guild_votes WHERE cycle=$1 AND guild=$2', [n, guild])
    requireThat(await one(db, "SELECT 1 FROM political_seats WHERE seat=$1 AND chamber='guildes' AND holder=$2", [guild, p.account]), 'mandat', 'Le siège reconnu de la guilde est requis.')
    if (f.operation === 'retirer-avis-guilde') {
      requireThat(prior?.piece === id, 'avis', 'Cette guilde doit avoir reconnu cette œuvre.')
      await db.query('DELETE FROM pro_art_guild_votes WHERE cycle=$1 AND guild=$2', [n, guild])
      return
    }
    requireThat(f.independant === 'oui' && await guildRecognition(db, p.id, guild, piece) && !await one(db, 'SELECT 1 FROM pro_art_votes WHERE piece=$1 AND signer=$2', [id, p.id]), 'indépendance', 'La direction, le représentant et les intérêts doivent être indépendants.')
    if (prior) {
      requireThat(prior.piece === id && prior.signer === p.id, 'avis', 'Cette guilde a déjà reconnu une œuvre ce cycle.')
      return
    }
    await db.query('INSERT INTO pro_art_guild_votes(cycle,guild,piece,signer) VALUES($1,$2,$3,$4)', [n, guild, id, p.id])
    return
  }
  const vote = await one(db, 'SELECT * FROM pro_art_votes WHERE cycle=$1 AND house=$2', [n, p.house])
  if (f.operation === 'retirer-avis') {
    requireThat(vote?.piece === id && await representsHouse(db, p.id, p.house), 'avis', 'La Maison doit avoir reconnu cette œuvre.')
    await db.query('DELETE FROM pro_art_votes WHERE cycle=$1 AND house=$2', [n, p.house])
    return
  }
  requireThat(await independent(db, p.id, p.house, piece) && f.independant === 'oui' && !await one(db, 'SELECT 1 FROM pro_art_guild_votes WHERE piece=$1 AND signer=$2', [id, p.id]), 'indépendance', 'Une Maison indépendante de l’auteur et du sujet doit reconnaître cette version.')
  if (vote) {
    requireThat(vote.piece === id && vote.signer === p.id, 'avis', 'Votre Maison a déjà reconnu une œuvre ce cycle.')
    return
  }
  await db.query('INSERT INTO pro_art_votes(cycle,house,piece,signer) VALUES($1,$2,$3,$4)', [n, p.house, id, p.id])
}
export async function sealArts(db: Db, n: number) {
  for (const entry of await rows(db, `SELECT x.*,w.hidden,d.reservation,r.state AS aura_state FROM pro_art x JOIN works w ON w.id=x.work
    LEFT JOIN art_aura_funding_v51 d ON d.piece=x.id LEFT JOIN aura_reservations r ON r.reference=d.reservation
    WHERE x.cycle=$1 AND x.state='présentée' ORDER BY x.id`, [n])) {
    const author = await profile(db, entry.author), seen = new Set<string>(), signers = new Set<string>(), dates: Date[] = []
    for (const v of await rows(db, `SELECT house AS org,false AS guild,signer,signed_at FROM pro_art_votes WHERE piece=$1 UNION ALL
      SELECT guild,true,signer,signed_at FROM pro_art_guild_votes WHERE piece=$1 ORDER BY signed_at,org,guild`, [entry.id])) {
      const root = v.guild ? await guildRecognition(db, v.signer, v.org, entry) : await independent(db, v.signer, v.org, entry)
      if (root && !seen.has(root) && !signers.has(v.signer)) {
        seen.add(root)
        signers.add(v.signer)
        dates.push(v.signed_at)
      }
    }
    const auraReady = !entry.reservation || entry.aura_state === 'reserved' && await auraEnabled(db)
    const ok = auraReady && author && artRights(author) && !entry.hidden && dates.length >= 2
    await db.query('INSERT INTO pro_art_counts VALUES($1,$2,$3)', [entry.id, dates.length, dates[1] || null])
    await db.query("INSERT INTO pro_seals VALUES($1,'œuvre',$2,$3,$4)", [n, entry.id, !!ok, ok ? '' :
      auraReady ? 'Version ou reconnaissances indépendantes insuffisantes.' : 'La réservation d’Aura n’est plus disponible.'])
  }
}
export async function settleArts(db: Db, n: number) {
  const entries = await rows(db, `SELECT p.*,s.accepted,s.reason AS verdict,c.votes,d.reservation,r.state AS aura_state,w.hidden FROM pro_art p
    JOIN pro_seals s ON s.ref=p.id AND s.kind='œuvre' JOIN works w ON w.id=p.work
    LEFT JOIN art_aura_funding_v51 d ON d.piece=p.id LEFT JOIN aura_reservations r ON r.reference=d.reservation
    JOIN pro_art_counts c ON c.piece=p.id WHERE s.cycle=$1 ORDER BY p.target_kind,p.target,s.accepted DESC,c.votes DESC,c.threshold_at NULLS LAST,p.id`, [n])
  const rates = await majorAchievementRates(db)
  const effects = new Map<string, {
    kind: string
    target: string
    pieces: Array<{id: string; work: string; author: string; effect: number}>
  }>(), out = []
  for (const e of entries) {
    const key = e.target_kind + '/' + e.target, group = effects.get(key) || { kind: e.target_kind, target: e.target, pieces: [] as Array<{id: string; work: string; author: string; effect: number}> }
    const author = e.reservation && e.accepted ? await profile(db, e.author) : undefined
    const eligible = !e.reservation || Boolean(author && artRights(author) && !e.hidden && e.aura_state === 'reserved'
      && await auraEnabled(db) && await targetHouse(db, e.target_kind, e.target))
    const retained = e.accepted && eligible && group.pieces.length < 2
    if (e.reservation) {
      if (retained && author) await resolveAura(db, { id: author.account, elevated: false }, e.author, e.reservation, 'committed')
      else await releaseArtAura(db, e.reservation)
    }
    if (retained) {
      group.pieces.push({ id: e.id, work: e.work, author: e.author, effect: e.effect })
      effects.set(key, group)
    }
    await finishSlots(db, n, 'œuvre', e.id, true)
    await db.query('UPDATE pro_art SET state=$2,reason=$3 WHERE id=$1', [e.id, retained ? 'retenue' : 'écartée', e.verdict || (!eligible ? 'Version, auteur, sujet ou réservation indisponible.' : !retained ? 'Deux œuvres déjà retenues pour ce sujet.' : '')])
    out.push({ œuvre: e.id, retenue: Boolean(retained), reconnaissances: e.votes })
  }
  for (const g of effects.values()) {
    const last = await one(db, 'SELECT final FROM pro_prestige WHERE target_kind=$1 AND target=$2 ORDER BY cycle DESC LIMIT 1', [g.kind, g.target])
    const grant = await one(db, "SELECT goods->>'prestige' AS initial FROM grants WHERE beneficiary=$1 AND kind=$2", [g.target, g.kind === 'personnage' ? 'personnage' : 'trésor'])
    const initial = Number(last?.final ?? grant?.initial ?? 3), delta = g.pieces.reduce((sum, p) => sum + p.effect, 0)
    const final = Math.min(6, Math.max(0, initial + delta))
    await db.query('INSERT INTO pro_prestige VALUES($1,$2,$3,$4,$5,$6)', [n, g.kind, g.target, initial, delta, final])
    if (rates) {
      let remaining = Math.abs(final - initial)
      for (const piece of g.pieces) {
        if (remaining > 0 && Math.sign(piece.effect) === Math.sign(final - initial)) {
          await recordMajorAchievement(db, rates, 'œuvre', piece.work, piece.id, piece.author, n)
          remaining -= Math.abs(piece.effect)
        }
      }
    }
  }
  return out
}
