import { audit, field, one, permit, requireThat, rows, version, type Actor, type Db, type Fields } from './db'
import { uuid } from './professional'

export const frontierFamilies = ['corsaires', 'pirates', 'renégats', 'insurgés', 'chevaliers déchus'] as const
const operations = ['créer', 'modifier', 'archiver', 'rouvrir'] as const

export async function frontierGroups(db: Db, actor: Actor) {
  await permit(db, actor, 'régie')
  return Promise.all([
    rows<{
      id: string; name: string; family: string; corsair_company: string | null;
      profile: string; circumstances: string; history: string;
      archived: boolean; revision: number; updated_at: Date;
    }>(db, 'SELECT * FROM frontier_groups ORDER BY archived, lower(name), id'),
    rows<{id: string; name: string}>(db, 'SELECT id,name FROM corsair_companies ORDER BY name,id'),
  ])
}

export async function frontierAction(db: Db, actor: Actor, f: Fields) {
  await permit(db, actor, 'régie')
  const operation = operations.find(op => op === f.operation)
  requireThat(operation, 'opération', 'Action de Régie inconnue.')
  const id = uuid(f.id)
  if (operation === 'archiver' || operation === 'rouvrir') {
    const archived = operation === 'archiver'
    const changed = await one(db, `UPDATE frontier_groups
      SET archived=$2,revision=revision+1,updated_at=now()
      WHERE id=$1 AND revision=$3 AND archived<>$2 RETURNING id`, [id, archived, version(f)])
    requireThat(changed, 'version', 'Le dossier a évolué. Relisez-le avant de continuer.')
    await audit(db, actor.id, 'confins.'+operation, id)
    return
  }
  const name = field(f, 'nom', 100)
  const family = frontierFamilies.find(value => value === f.famille)
  requireThat(family, 'famille', 'Choisissez une famille de forces des confins.')
  const link = f.compagnie ? uuid(f.compagnie) : null
  requireThat(!link || family === 'corsaires' &&
    await one(db, 'SELECT id FROM corsair_companies WHERE id=$1', [link]),
  'compagnie', 'Sélectionnez une compagnie corsaire reconnue par le greffe.')
  const values = [id, name, family, link,
    field(f, 'profil', 4000, false), field(f, 'situation', 4000, false), field(f, 'historique', 4000, false)]
  if (operation === 'créer') {
    const created = await one(db, `INSERT INTO frontier_groups
      (id,name,family,corsair_company,profile,circumstances,history)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING id`, values)
    requireThat(created, 'doublon', 'Ce nom ou cette compagnie est déjà enregistré dans le registre.')
  } else {
    const changed = await one(db, `UPDATE frontier_groups
      SET name=$2,family=$3,corsair_company=$4,profile=$5,circumstances=$6,history=$7,
        revision=revision+1,updated_at=now()
      WHERE id=$1 AND revision=$8 AND NOT archived
        AND NOT EXISTS (SELECT 1 FROM frontier_groups g WHERE g.id<>$1
          AND (lower(btrim(g.name))=lower(btrim($2)) OR g.corsair_company=$4))
      RETURNING id`, [...values, version(f)])
    requireThat(changed, 'version', 'Le dossier a évolué ou le nom ou la compagnie est déjà utilisé.')
  }
  await audit(db, actor.id, 'confins.'+operation, id)
}
