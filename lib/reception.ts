import { randomUUID } from 'node:crypto'
import { catalogue } from './catalogue'
import {
  audit,
  field,
  one,
  permit,
  requireThat,
  rows,
  type Actor,
  type Db,
  type Fields,
} from './db'

export { availableWorlds } from './reservations'
import { reviewChoice } from './reservations'

export async function manageReception(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  if (
    [
      'ouvrir',
      'suspendre',
      'nettoyer',
      'délai',
      'invalider',
      'illustration',
      'renommer-officiel',
    ].includes(f.choix)
  )
    return reviewChoice(db, a, f)
  requireThat(f.choix !== 'tirer', 'choix', 'Le premier fief est choisi par son fondateur.')
  const reason = field(f, 'motif', 800)
  if (f.choix === 'inscrire-réserve') {
    const system = field(f, 'système', 80),
      name = field(f, 'nom', 100)
    requireThat(
      catalogue.systems.some((s) => s.name === system) &&
        !(await one(db, 'SELECT 1 FROM fiefs WHERE lower(name)=lower($1)', [name])),
      'registre',
      'Système inconnu ou désignation déjà inscrite.',
    )
    const id = randomUUID()
    await db.query("INSERT INTO fiefs(id,name,system_name,kind) VALUES($1,$2,$3,'fermé')", [
      id,
      name,
      system,
    ])
    await db.query(
      'INSERT INTO reception_register(fief,actor,source,profile) VALUES($1,$2,$3,$4)',
      [id, a.id, reason, field(f, 'profil', 1200)],
    )
    await db.query('INSERT INTO reception_policies VALUES($1,false,$2,$3)', [
      id,
      f.officiel === 'oui',
      reason,
    ])
    await audit(db, a.id, 'fief.inscrire_réserve', id, reason)
    return
  }
  if (f.choix === 'passage') {
    const home = catalogue.houses.find((h) => h.id === f.suzerain)?.home
    requireThat(
      catalogue.systems.find((s) => s.name === home)?.links.includes(f.destination),
      'passage',
      'Choisissez un système adjacent au suzerain.',
    )
    await db.query(
      `INSERT INTO reception_passages VALUES($1,$2,$3,$4,$5) ON CONFLICT(suzerain,destination)
      DO UPDATE SET functional=excluded.functional,permitted=excluded.permitted,reason=excluded.reason`,
      [f.suzerain, f.destination, f.fonctionnelle === 'oui', f.autorisé === 'oui', reason],
    )
  } else {
    requireThat(f.choix === 'profil', 'opération', 'Opération inconnue.')
    const official = catalogue.planets.some((p) => p.id === f.fief) || f.officiel === 'oui'
    await db.query(
      `INSERT INTO reception_policies VALUES($1,$2,$3,$4) ON CONFLICT(fief)
      DO UPDATE SET viable=excluded.viable,official=reception_policies.official OR excluded.official,reason=excluded.reason`,
      [f.fief, f.viable === 'oui', official, reason],
    )
  }
  await audit(db, a.id, 'accueil.' + f.choix, f.tirage || f.suzerain || f.fief, reason)
}
export async function leadsFief(db: Db, account: string, fief: string) {
  return !!await one(db, `SELECT 1 FROM fiefs f JOIN titles t ON t.house=f.holder
    JOIN people p ON p.id=t.person AND p.house=t.house
    WHERE f.id=$1 AND t.ended_at IS NULL AND p.account=$2 AND p.state='actif'`, [fief, account])
}

export async function worldEdition(db: Db, a: Actor, f: Fields, image?: string) {
  const world = await one(
    db,
    'SELECT f.*,coalesce(p.official,true) official FROM fiefs f LEFT JOIN reception_policies p ON p.fief=f.id WHERE f.id=$1',
    [f.fief],
  )
  if (f.choix === 'modifier-fiche') {
    requireThat(await leadsFief(db, a.id, f.fief), 'accès', 'Seul le chef de la Maison titulaire peut modifier cette fiche.')
    const last = await one(db, "SELECT * FROM world_editions WHERE fief=$1 AND status='publié'", [f.fief])
    requireThat(String(last?.version ?? 0) === f.version, 'version', 'La fiche a changé. Rechargez-la avant de la modifier.')
    if (last) await db.query("UPDATE world_editions SET status='archivé' WHERE id=$1", [last.id])
    await db.query(`INSERT INTO world_editions(fief,house,author,version,name,capital,palace,story,image,rights,status)
      SELECT $1,$2,$3,coalesce(max(version),0)+1,$4,$5,$6,$7,$8,$9,'publié' FROM world_editions WHERE fief=$1`,
      [f.fief, world!.holder, a.id, last?.name ?? '', field(f,'capitale',100,false),
       field(f,'palais',100,false), field(f,'récit',3000), last?.image ?? null, last?.rights ?? ''])
    await audit(db, a.id, 'monde.modifier-fiche', f.fief)
    return
  }
  requireThat(world?.ancestral, 'fief', 'Aucun premier fief attribué.')
  if (f.choix === 'proposer') {
    requireThat(
      await one(db, "SELECT 1 FROM people WHERE account=$1 AND state='actif' AND house=$2", [
        a.id,
        world.ancestral,
      ]),
      'accès',
      'Seuls les membres actifs de la Maison peuvent proposer une édition.',
    )
    const name = field(f, 'nom', 100, false)
    requireThat(!name || !world.official, 'canon', 'Le nom officiel de ce monde est protégé.')
    const story = field(f, 'récit', 3000),
      rights = field(f, 'droits', 400, !!image)
    await db.query(
      `INSERT INTO world_editions(fief,house,author,version,name,capital,palace,story,image,rights,status)
      SELECT $1,$2,$3,coalesce(max(version),0)+1,$4,$5,$6,$7,$8,$9,'soumis' FROM world_editions WHERE fief=$1`,
      [
        world.id,
        world.ancestral,
        a.id,
        name,
        field(f, 'capitale', 100, false),
        field(f, 'palais', 100, false),
        story,
        image || null,
        rights,
      ],
    )
  } else {
    await permit(db, a, 'régie')
    const e = await one(
      db,
      "SELECT * FROM world_editions WHERE id=$1 AND fief=$2 AND status='soumis'",
      [f.id, world.id],
    )
    requireThat(
      e && e.author !== a.id && ['publier', 'refuser'].includes(f.choix),
      'édition',
      'Une autre personne doit relire cette version.',
    )
    const reason = field(f, 'motif', 600)
    if (f.choix === 'publier') {
      requireThat(
        !e.name ||
          (!world.official &&
            !(await one(
              db,
              `SELECT 1 FROM fiefs WHERE lower(name)=lower($1) AND id<>$2 UNION ALL SELECT 1 FROM world_editions WHERE lower(name)=lower($1) AND status='publié' AND fief<>$2`,
              [e.name, world.id],
            ))),
        'canon',
        'Nom officiel ou déjà attribué.',
      )
      await db.query(
        "UPDATE world_editions SET status='archivé' WHERE fief=$1 AND status='publié'",
        [world.id],
      )
    }
    await db.query('UPDATE world_editions SET status=$2,reviewer=$3,reason=$4 WHERE id=$1', [
      e.id,
      f.choix === 'publier' ? 'publié' : 'refusé',
      a.id,
      reason,
    ])
  }
  await audit(db, a.id, 'monde.' + f.choix, world.id)
}
