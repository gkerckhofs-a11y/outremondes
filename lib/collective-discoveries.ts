import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { catalogue } from './catalogue'
import { auraEnabled, awardAura } from './aura'
import { economyTest } from './economy-ledger'
import { uuid } from './professional'

const newSystemReward = 15

async function publicSystem(db: Db, system: string) {
  return catalogue.systems.some(entry => entry.name.toLowerCase() === system.toLowerCase())
    || Boolean(await one(db, 'SELECT 1 FROM collective_discoveries_v51 WHERE lower(system_name)=lower($1) AND published_at IS NOT NULL', [system]))
    || Boolean(await one(db, 'SELECT 1 FROM fiefs WHERE lower(system_name)=lower($1) AND atlas_visible_v51(id)', [system]))
}

async function hiddenTarget(db: Db, world: string, kind: string) {
  const target = await one<{id: string; system_name: string}>(db, 'SELECT id,system_name FROM fiefs WHERE id=$1 AND NOT atlas_visible_v51(id)', [world])
  requireThat(target, 'découverte', 'La cible doit être un monde encore caché dans l’Atlas de recette.')
  if (kind === 'système') requireThat(!await publicSystem(db, target.system_name), 'découverte', 'Le système figure déjà au registre public.')
  return target
}

export async function discoveryShareTotal(db: Db, expedition: string) {
  const discovery = await one<{reward_points: number | null}>(db, 'SELECT reward_points FROM collective_discoveries_v51 WHERE expedition=$1', [expedition])
  return discovery?.reward_points ?? newSystemReward
}

export async function prepareCollectiveDiscovery(db: Db, fields: Fields, expedition: string, missionWorld: string) {
  if (!fields.cible) return
  const kind = fields.type_decouverte
  requireThat(['monde', 'système'].includes(kind) && fields.cible !== missionWorld,
    'découverte', 'Choisissez une cible distincte du lieu de départ.')
  const target = await hiddenTarget(db, fields.cible, kind)
  const reward = kind === 'monde' && await auraEnabled(db) && await publicSystem(db, target.system_name)
    ? await one<{points: number; version: string}>(db, "SELECT points,version FROM aura_action_policies WHERE enabled AND code='premiere-planete'")
    : undefined
  await db.query(`INSERT INTO collective_discoveries_v51(expedition,world,system_name,kind,dossier,public_notice,reward_points,reward_policy)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [expedition, target.id, target.system_name, kind,
    field(fields, 'dossier', 4000), field(fields, 'notice', 1000), reward?.points ?? null, reward?.version ?? null])
  if (reward) {
    await db.query('DELETE FROM collective_reward_shares_v51 WHERE expedition=$1', [expedition])
    await db.query('UPDATE collective_expeditions_v51 SET revision=revision+1 WHERE id=$1', [expedition])
  }
}

export async function collectiveDiscoveryStaff(db: Db, actor: Actor, fields: Fields) {
  await permit(db, actor, 'régie')
  requireThat(process.env.OUTRECIEL_V51_COLLECTIVE === '1' && await economyTest(db),
    'campagne', 'Recette collective fermée requise.')
  const id = uuid(fields.id)
  const record = await one(db, 'SELECT * FROM collective_discoveries_v51 WHERE expedition=$1 FOR UPDATE', [id])
  requireThat(record, 'découverte', 'Dossier indisponible.')

  if (fields.operation === 'collectif-publier-découverte') {
    requireThat(record.recognized_at && record.publication_requested_at && !record.published_at,
      'découverte', 'Une demande explicite doit suivre la reconnaissance.')
    await db.query('UPDATE collective_discoveries_v51 SET published_at=now() WHERE expedition=$1', [id])
    await audit(db, actor.id, fields.operation, id)
    return
  }
  requireThat(!record.recognized_at && await one(db, 'SELECT 1 FROM collective_log_v51 WHERE expedition=$1 AND phase=3', [id]),
    'découverte', 'La mission doit avoir achevé ses trois phases et la découverte être encore à reconnaître.')
  const target = await hiddenTarget(db, record.world, record.kind)
  requireThat(target.system_name === record.system_name, 'découverte', 'Le rattachement de la cible a changé.')
  const existing = await one(db, `SELECT 1 FROM collective_discoveries_v51 WHERE recognized_at IS NOT NULL
    AND (world=$3 OR ($1='système' AND kind='système' AND lower(system_name)=lower($2)))`, [record.kind, record.system_name, record.world])
  requireThat(!existing, 'découverte', 'Cette première découverte a déjà été reconnue.')
  const sciences = field(fields, 'sciences', 500)
  const gates = field(fields, 'passeurs', 500)
  const reward = record.kind === 'système' ? newSystemReward : record.reward_points
  if (reward) {
    requireThat(await auraEnabled(db), 'aura_inactive', 'Ouvrez le registre Aura de recette.')
    const shares = await rows(db, 'SELECT person,points,signed_at FROM collective_reward_shares_v51 WHERE expedition=$1 ORDER BY person', [id])
    requireThat(shares.length >= 2 && shares.every(share => share.signed_at) &&
      shares.reduce((sum, share) => sum + share.points, 0) === reward, 'partage', `Le partage signé doit totaliser ${reward} points.`)
    for (const share of shares) {
      if (!share.points || await one(db, 'SELECT 1 FROM aura_death_recognitions WHERE person=$1', [share.person])) continue
      await awardAura(db, share.person, share.points, 'découverte/' + id + '/' + share.person, 'Première découverte reconnue')
    }
  }
  await db.query(`UPDATE collective_discoveries_v51 SET sciences_review=$2,gate_review=$3,recognized_at=now(),recognized_by=$4
    WHERE expedition=$1`, [id, sciences, gates, actor.id])
  await audit(db, actor.id, fields.operation, id)
}

export async function publicDiscoveryNotices(db: Db) {
  if (process.env.OUTRECIEL_V51_COLLECTIVE !== '1' || !await economyTest(db)) return []
  return rows(db, `SELECT d.expedition,d.world,f.name,d.system_name,d.public_notice FROM collective_discoveries_v51 d
    JOIN fiefs f ON f.id=d.world WHERE d.published_at IS NOT NULL ORDER BY d.published_at DESC,d.expedition`)
}
