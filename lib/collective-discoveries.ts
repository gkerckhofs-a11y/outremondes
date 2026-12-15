import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { catalogue } from './catalogue'
import { auraEnabled, awardAura } from './aura'
import { economyTest } from './economy-ledger'
import { discoveryAllocation } from './discovery-allocation'
import { uuid } from './professional'

const newSystemReward = 15

export async function publicSystem(db: Db, system: string) {
  return catalogue.systems.some(entry => entry.name.toLowerCase() === system.toLowerCase())
    || Boolean(await one(db, 'SELECT 1 FROM collective_discoveries_v51 WHERE lower(system_name)=lower($1) AND published_at IS NOT NULL', [system]))
    || Boolean(await one(db, 'SELECT 1 FROM fiefs WHERE lower(system_name)=lower($1) AND atlas_visible_v51(id)', [system]))
}

async function hiddenTarget(db: Db, world: string, kind: string) {
  const target = await one<{id: string; system_name: string}>(db, 'SELECT id,system_name FROM fiefs WHERE id=$1 AND NOT atlas_visible_v51(id)', [world])
  requireThat(target, 'découverte', 'Choisissez un monde encore absent de l’Atlas public.')
  if (kind === 'système') requireThat(!await publicSystem(db, target.system_name), 'découverte', 'Le système figure déjà au registre public.')
  return target
}

type RewardKind = 'monde' | 'système' | 'passage' | 'objet'
type Discovery = { world: string; system_name: string; kind: 'monde' | 'système'; reward_points: number | null;
  recognized_at: Date | null; publication_requested_at: Date | null; published_at: Date | null }
type Extra = { kind: 'passage' | 'objet'; identity: string; points: number }

export async function discoveryRewardTotals(db: Db, expedition: string) {
  const totals = await rows<{points: number}>(db, `SELECT reward_points AS points FROM collective_discoveries_v51
    WHERE expedition=$1 AND reward_points IS NOT NULL
    UNION SELECT 15 FROM collective_discoveries_v51 WHERE expedition=$1 AND kind='système'
    UNION SELECT points FROM collective_additional_discoveries_v51 WHERE expedition=$1 ORDER BY points DESC`, [expedition])
  return totals.map(row => row.points)
}

export async function discoveryShareTotal(db: Db, expedition: string) {
  return (await discoveryRewardTotals(db, expedition))[0] ?? newSystemReward
}

async function discoveryPolicy(db: Db, code: string) {
  if (!await auraEnabled(db)) return undefined
  return one<{points: number; version: string}>(db, 'SELECT points,version FROM aura_action_policies WHERE enabled AND code=$1', [code])
}

export async function prepareCollectiveDiscovery(db: Db, fields: Fields, expedition: string, missionWorld: string) {
  let revised = false
  if (fields.cible) {
    const kind = fields.type_decouverte
    requireThat(['monde', 'système'].includes(kind) && fields.cible !== missionWorld,
      'découverte', 'Choisissez une cible distincte du lieu de départ.')
    const target = await hiddenTarget(db, fields.cible, kind)
    const reward = kind === 'monde' && await publicSystem(db, target.system_name)
      ? await discoveryPolicy(db, 'premiere-planete') : undefined
    await db.query(`INSERT INTO collective_discoveries_v51(expedition,world,system_name,kind,dossier,public_notice,reward_points,reward_policy)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [expedition, target.id, target.system_name, kind,
      field(fields, 'dossier', 4000), field(fields, 'notice', 1000), reward?.points ?? null, reward?.version ?? null])
    revised = Boolean(reward)
  }
  if (fields.passage_a || fields.passage_b || fields.passage_dossier?.trim()) {
    const a = field(fields, 'passage_a', 200), b = field(fields, 'passage_b', 200)
    const endpoints = (await rows<{id: string}>(db, 'SELECT id FROM fiefs WHERE id=ANY($1) ORDER BY id COLLATE "C"', [[a,b]])).map(place => place.id)
    requireThat(endpoints.length === 2, 'découverte', 'Le passage doit relier deux lieux distincts du registre.')
    const rate = await discoveryPolicy(db, 'premier-passage')
    requireThat(rate, 'aura-barème', 'La prime de passage est fermée.')
    await db.query(`INSERT INTO collective_additional_discoveries_v51(expedition,kind,identity,description,endpoint_a,endpoint_b,points,policy)
      VALUES($1,'passage',$2,$3,$4,$5,$6,$7)`, [expedition, JSON.stringify(endpoints), field(fields,'passage_dossier',4000),
      endpoints[0], endpoints[1], rate.points, rate.version])
    revised = true
  }
  if (fields.objet_reference?.trim() || fields.objet_dossier?.trim()) {
    const ref = field(fields, 'objet_reference', 160).normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ')
    const rate = await discoveryPolicy(db, 'premier-objet-remarquable')
    requireThat(rate, 'aura-barème', 'La prime d’objet remarquable est fermée.')
    await db.query(`INSERT INTO collective_additional_discoveries_v51(expedition,kind,identity,description,points,policy)
      VALUES($1,'objet',$2,$3,$4,$5)`, [expedition, ref, field(fields,'objet_dossier',4000), rate.points, rate.version])
    revised = true
  }
  if (revised) {
    await db.query('DELETE FROM collective_reward_shares_v51 WHERE expedition=$1', [expedition])
    await db.query('UPDATE collective_expeditions_v51 SET revision=revision+1 WHERE id=$1', [expedition])
  }
}

async function recognizeWorld(db: Db, actor: Actor, id: string, record: Discovery, fields: Fields) {
  requireThat(!record.recognized_at, 'découverte', 'Ce résultat a déjà été reconnu.')
  const target = await hiddenTarget(db, record.world, record.kind)
  requireThat(target.system_name === record.system_name, 'découverte', 'Le rattachement de la cible a changé.')
  const existing = await one(db, `SELECT 1 FROM collective_discoveries_v51 WHERE recognized_at IS NOT NULL
    AND (world=$3 OR ($1='système' AND kind='système' AND lower(system_name)=lower($2)))`, [record.kind, record.system_name, record.world])
  requireThat(!existing, 'découverte', 'Cette première découverte a déjà été reconnue.')
  await db.query(`UPDATE collective_discoveries_v51 SET sciences_review=$2,gate_review=$3,recognized_at=now(),recognized_by=$4
    WHERE expedition=$1`, [id, field(fields,'sciences',500), field(fields,'passeurs',500), actor.id])
  return record.kind === 'système' ? newSystemReward : record.reward_points ?? 0
}

export async function collectiveDiscoveryStaff(db: Db, actor: Actor, fields: Fields) {
  await permit(db, actor, 'régie')
  requireThat(process.env.OUTRECIEL_V51_COLLECTIVE === '1' && await economyTest(db),
    'campagne', 'Les expéditions collectives ne sont pas ouvertes pour cette campagne.')
  const id = uuid(fields.id)
  const record = await one<Discovery>(db, 'SELECT * FROM collective_discoveries_v51 WHERE expedition=$1 FOR UPDATE', [id])
  if (fields.operation === 'collectif-publier-découverte') {
    requireThat(record?.recognized_at && record.publication_requested_at && !record.published_at,
      'découverte', 'Une demande explicite doit suivre la reconnaissance.')
    await db.query('UPDATE collective_discoveries_v51 SET published_at=now() WHERE expedition=$1', [id])
    await audit(db, actor.id, fields.operation, id)
    return
  }
  const extras = await rows<Extra>(db, 'SELECT kind,identity,points FROM collective_additional_discoveries_v51 WHERE expedition=$1 ORDER BY kind', [id])
  const requested = extras.filter(candidate => fields['reconnaitre_' + candidate.kind] === 'oui')
  const world = record && (!extras.length || fields.reconnaitre_monde === 'oui') ? record : null
  requireThat(fields.operation === 'collectif-reconnaître-découverte' && (world || requested.length) &&
    !await one(db, 'SELECT 1 FROM collective_discovery_resolutions_v51 WHERE expedition=$1', [id]) &&
    await one(db, 'SELECT 1 FROM collective_log_v51 WHERE expedition=$1 AND phase=3', [id]),
    'découverte', 'La mission doit avoir achevé ses trois phases et un résultat doit rester à reconnaître.')
  const rewards: {kind: RewardKind; points: number}[] = []
  if (world) rewards.push({ kind:world.kind, points:await recognizeWorld(db,actor,id,world,fields) })
  for (const candidate of requested) {
    const proof = field(fields, 'preuve_'+candidate.kind, 1000)
    if (candidate.kind === 'passage') requireThat(fields.trajet_reproductible === 'oui', 'découverte', 'Confirmez que les Passeurs ont vérifié un trajet reproductible.')
    else requireThat(['sciences','archivistes'].includes(fields.institution_objet), 'découverte', 'Identifiez l’institution qui a attesté l’objet remarquable.')
    requireThat(!await one(db, 'SELECT 1 FROM collective_additional_discoveries_v51 WHERE kind=$1 AND identity=$2 AND recognized_at IS NOT NULL',
      [candidate.kind,candidate.identity]), 'découverte', 'Cette première découverte a déjà été reconnue.')
    await db.query(`UPDATE collective_additional_discoveries_v51 SET proof=$3,recognized_at=now() WHERE expedition=$1 AND kind=$2`,
      [id,candidate.kind,candidate.kind==='objet' ? fields.institution_objet+' · '+proof : proof])
    rewards.push(candidate)
  }
  const [winner] = rewards.sort((a,b) => b.points-a.points)
  if (winner.points) {
    requireThat(await auraEnabled(db), 'aura_inactive', 'Ouvrez le registre de l’Aura.')
    const basis = await discoveryShareTotal(db,id)
    const shares = await rows<{person:string;points:number;signed_at:Date|null}>(db,
      'SELECT person,points,signed_at FROM collective_reward_shares_v51 WHERE expedition=$1 ORDER BY person', [id])
    requireThat(shares.length >= 2 && shares.every(share => share.signed_at) &&
      shares.reduce((sum, share) => sum + share.points, 0) === basis, 'partage', `Le partage signé doit totaliser ${basis} points.`)
    for (const [person,points] of discoveryAllocation(shares,winner.points)) {
      if (!points || await one(db, 'SELECT 1 FROM aura_death_recognitions WHERE person=$1', [person])) continue
      await awardAura(db, person, points, 'découverte/' + id + '/' + person, 'Première découverte reconnue')
    }
  }
  await db.query(`INSERT INTO collective_discovery_resolutions_v51(expedition,winning_kind,points,recognized_by)
    VALUES($1,$2,$3,$4)`, [id,winner.points ? winner.kind : null,winner.points,actor.id])
  await audit(db, actor.id, fields.operation, id)
}

export async function publicDiscoveryNotices(db: Db) {
  if (process.env.OUTRECIEL_V51_COLLECTIVE !== '1' || !await economyTest(db)) return []
  return rows(db, `SELECT d.expedition,d.world,f.name,d.system_name,d.public_notice FROM collective_discoveries_v51 d
    JOIN fiefs f ON f.id=d.world WHERE d.published_at IS NOT NULL ORDER BY d.published_at DESC,d.expedition`)
}
