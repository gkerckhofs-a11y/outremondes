import { audit, field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { catalogue } from './catalogue'
import { auraEnabled, awardAura } from './aura'
import { economyTest } from './economy-ledger'
import { uuid } from './professional'

async function hiddenTarget(db: Db, world: string, kind: string) {
  const target = await one(db, 'SELECT id,system_name FROM fiefs WHERE id=$1 AND NOT atlas_visible_v51(id)', [world])
  requireThat(target, 'découverte', 'La cible doit être un monde encore caché dans l’Atlas de recette.')
  if (kind === 'système') {
    const knownSystem = catalogue.systems.some(system => system.name.toLowerCase() === target.system_name.toLowerCase())
    const published = await one(db, 'SELECT 1 FROM collective_discoveries_v51 WHERE lower(system_name)=lower($1) AND published_at IS NOT NULL', [target.system_name])
    requireThat(!knownSystem && !published && !await one(db,
      'SELECT 1 FROM fiefs WHERE lower(system_name)=lower($1) AND atlas_visible_v51(id)', [target.system_name]),
      'découverte', 'Le système figure déjà au registre public.')
  }
  return target
}

export async function prepareCollectiveDiscovery(db: Db, fields: Fields, expedition: string, missionWorld: string) {
  if (!fields.cible) return
  const kind = fields.type_decouverte
  requireThat(['monde', 'système'].includes(kind) && fields.cible !== missionWorld,
    'découverte', 'Choisissez une cible distincte du lieu de départ.')
  const target = await hiddenTarget(db, fields.cible, kind)
  await db.query(`INSERT INTO collective_discoveries_v51(expedition,world,system_name,kind,dossier,public_notice)
    VALUES($1,$2,$3,$4,$5,$6)`, [expedition, target.id, target.system_name, kind,
    field(fields, 'dossier', 4000), field(fields, 'notice', 1000)])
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
  if (record.kind === 'système') {
    requireThat(await auraEnabled(db), 'aura_inactive', 'Ouvrez le registre Aura de recette.')
    const shares = await rows(db, 'SELECT person,points,signed_at FROM collective_reward_shares_v51 WHERE expedition=$1', [id])
    requireThat(shares.length >= 2 && shares.every(share => share.signed_at) &&
      shares.reduce((sum, share) => sum + share.points, 0) === 15, 'partage', 'Le partage signé doit totaliser 15 points.')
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
