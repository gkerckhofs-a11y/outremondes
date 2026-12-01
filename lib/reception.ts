import { randomInt, randomUUID } from 'node:crypto'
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

export async function availableWorlds(db: Db, house: string, suzerain: string) {
  const home = catalogue.houses.find((h) => h.id === suzerain)?.home
  const neighbours = catalogue.systems.find((s) => s.name === home)?.links || []
  return rows(
    db,
    `SELECT f.id,f.system_name FROM fiefs f
    JOIN reception_policies p ON p.fief=f.id AND p.viable
    LEFT JOIN reception_passages g ON g.suzerain=$2 AND g.destination=f.system_name
    WHERE f.kind='accueil' AND f.holder IS NULL AND (f.reserved_for IS NULL OR f.reserved_for=$1 OR f.reserved_until<=now())
      AND NOT EXISTS(SELECT FROM reception_draws d WHERE d.fief=f.id AND d.house<>$1 AND d.state<>'invalidé')
      AND (f.system_name=$3 OR (f.system_name=ANY($4) AND g.functional AND g.permitted))
    ORDER BY f.id`,
    [house, suzerain, home, neighbours],
  )
}

export async function drawWorld(db: Db, actor: Actor, house: string) {
  const h = await one(
    db,
    "SELECT * FROM houses WHERE id=$1 AND state IN ('soumis','reconnu') FOR UPDATE",
    [house],
  )
  requireThat(
    h && !(await one(db, 'SELECT 1 FROM fiefs WHERE ancestral=$1', [house])),
    'tirage',
    'Dossier soumis ou Maison en attente requis.',
  )
  const prior = await one(db, "SELECT * FROM reception_draws WHERE house=$1 AND state='réservé'", [
    house,
  ])
  if (prior) return prior
  const pool = await availableWorlds(db, house, h.overlord)
  const home = catalogue.houses.find((x) => x.id === h.overlord)?.home
  const local = pool.filter((x) => x.system_name === home)
  const eligible = local.length ? local : pool
  if (!eligible.length) return null
  const world = eligible[randomInt(eligible.length)].id
  const drawn = await one(
    db,
    'INSERT INTO reception_draws(house,fief,suzerain,actor,candidates) VALUES($1,$2,$3,$4,$5) RETURNING *',
    [house, world, h.overlord, actor.id, JSON.stringify(eligible.map((x) => x.id))],
  )
  await audit(db, actor.id, 'fief.tirage', house, world)
  return drawn
}
export async function manageReception(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'régie')
  if (f.choix === 'tirer') return drawWorld(db, a, f.maison)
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
  if (f.choix === 'invalider') {
    const changed = await one(
      db,
      "UPDATE reception_draws SET state='invalidé',reason=$2 WHERE id=$1 AND state='réservé' RETURNING house",
      [f.tirage, reason],
    )
    requireThat(changed, 'tirage', 'Cette réservation est close.')
  } else if (f.choix === 'passage') {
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
export async function worldEdition(db: Db, a: Actor, f: Fields, image?: string) {
  const world = await one(
    db,
    'SELECT f.*,coalesce(p.official,true) official FROM fiefs f LEFT JOIN reception_policies p ON p.fief=f.id WHERE f.id=$1',
    [f.fief],
  )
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
