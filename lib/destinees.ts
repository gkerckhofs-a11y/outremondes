import { randomBytes, randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { allowed, audit, field, one, rows, requireThat, type Actor, type Db, type Fields } from './db'
import { activeMember } from './economy-ledger'
export const domains = [
  'Santé et secours',
  'Piraterie',
  'Cour impériale',
  'Exploration',
  'Intrigues et diplomatie',
  'Rencontres',
]
export const stages: Record<string, string> = {
  draft: 'En préparation',
  review: 'À valider',
  live: 'En jeu',
  closed: 'Terminé',
}
export const cabinet = '/regie/destinees'
export const notebook = '/personnage?onglet=nexus#indices'
export async function rights(db: Db, a: Actor) {
  const director = await allowed(db, a, 'régie')
  const team = director
    ? []
    : await rows(db, 'SELECT domain,access FROM destiny_team WHERE account=$1', [a.id])
  return {
    director,
    visible: director ? domains : team.map((t) => String(t.domain)),
    write: director ? domains : team.filter((t) => t.access === 'animation').map((t) => String(t.domain)),
  }
}
async function discover(db: Db, a: Actor, f: Fields) {
  const p = await activeMember(db, a.id)
  requireThat(
    p && !(await one(db, 'SELECT 1 FROM aura_death_recognitions WHERE person=$1', [p.id])),
    'personnage',
    'Un personnage actif est nécessaire.',
  )
  const token = field(f, 'code', 50).toUpperCase().replace(/^OC-/, '')
  const c = await one(
    db,
    `SELECT s.dossier,s.ordinal,s.mode FROM destiny_steps s JOIN destiny_cases d ON d.id=s.dossier WHERE s.token=$1 AND d.state='live' FOR UPDATE OF s`,
    [token],
  )
  requireThat(c, 'indice', 'Cet indice est inconnu ou indisponible.')
  const args = [c.dossier, c.ordinal, p.id]
  const found = await rows(
    db,
    'SELECT person FROM destiny_finds WHERE dossier=$1 AND ordinal=$2',
    args.slice(0, 2),
  )
  if (found.some((r) => r.person === p.id)) return notebook
  requireThat(c.mode !== 'unique' || !found.length, 'pris', 'Quelqu’un est déjà passé ici.')
  if (c.mode === 'suite')
    requireThat(
      await one(
        db,
        'SELECT 1 FROM destiny_finds WHERE dossier=$1 AND ordinal=$2::integer-1 AND person=$3',
        args,
      ),
      'suite',
      'Il te manque un indice pour comprendre cette pièce.',
    )
  await db.query('INSERT INTO destiny_finds(dossier,ordinal,person) VALUES($1,$2,$3)', args)
  await audit(db, a.id, 'destinées.découverte', c.dossier, String(c.ordinal))
  return notebook
}
export async function destinyAction(db: Db, a: Actor, f: Fields, file?: File | null) {
  const op = field(f, 'operation', 40)
  if (op === 'lire') return discover(db, a, f)
  const r = await rights(db, a)
  const domain = f.domain
  if (op === 'acces') {
    requireThat(
      r.director && domains.includes(domain) && ['lecture', 'animation', 'retirer'].includes(f.access),
      'direction',
      'Accès réservé à la direction.',
    )
    const target = await one(
      db,
      `SELECT id FROM accounts WHERE id::text=$1 AND id<>$2 AND ($3='retirer' OR (verified AND NOT suspended AND kind<>'npc'))`,
      [f.account, a.id, f.access],
    )
    requireThat(target, 'compte', 'Compte indisponible.')
    if (f.access === 'retirer')
      await db.query('DELETE FROM destiny_team WHERE account=$1 AND domain=$2', [target.id, domain])
    else
      await db.query(
        'INSERT INTO destiny_team VALUES($1,$2,$3) ON CONFLICT(account,domain) DO UPDATE SET access=excluded.access',
        [target.id, domain, f.access],
      )
    if (f.access !== 'animation')
      await db.query(
        "UPDATE destiny_cases SET owner=$1,revision=revision+1 WHERE owner=$2 AND domain=$3 AND state IN ('draft','review')",
        [a.id, target.id, domain],
      )
    await audit(db, a.id, 'destinées.accès', target.id, domain + ' · ' + f.access)
    return cabinet + '?equipe=1'
  }
  let id = f.dossier
  if (op === 'creer') {
    requireThat(r.write.includes(domain), 'domaine', 'Domaine non autorisé.')
    id = randomUUID()
    await db.query('INSERT INTO destiny_cases(id,domain,owner,title,note) VALUES($1,$2,$3,$4,$5)', [
      id,
      domain,
      a.id,
      field(f, 'title', 120),
      field(f, 'note', 3000, false),
    ])
  } else {
    const d = await one(db, 'SELECT * FROM destiny_cases WHERE id::text=$1 FOR UPDATE', [id])
    requireThat(
      d && (r.director || (d.owner === a.id && r.write.includes(d.domain))),
      'dossier',
      'Dossier inaccessible.',
    )
    requireThat(
      String(d.revision) === f.revision,
      'revision',
      'Le dossier a changé. Rechargez-le avant de continuer.',
    )
    const draft = d.state === 'draft'
    if (op === 'modifier' && draft) {
      const owner = r.director ? f.owner || a.id : a.id
      requireThat(
        owner === a.id ||
          (await one(
            db,
            "SELECT 1 FROM destiny_team WHERE account::text=$1 AND domain=$2 AND access='animation'",
            [owner, d.domain],
          )),
        'responsable',
        'Responsable non habilité.',
      )
      await db.query('UPDATE destiny_cases SET title=$2,note=$3,owner=$4 WHERE id=$1', [
        id,
        field(f, 'title', 120),
        field(f, 'note', 3000, false),
        owner,
      ])
    } else if (op === 'etape' && draft) {
      const n = (await one(db, 'SELECT count(*)::int n FROM destiny_steps WHERE dossier=$1', [id]))!.n
      const k = Number(f.ordinal)
      requireThat(
        Number.isInteger(k) &&
          k > 0 &&
          k <= n + 1 &&
          ['collectif', 'unique', 'suite'].includes(f.mode) &&
          (k > 1 || f.mode !== 'suite'),
        'etape',
        'Étape ou condition invalide.',
      )
      let image: Buffer | null = null
      if (file?.size) {
        requireThat(
          file.size <= 4000000 && ['image/png', 'image/jpeg', 'image/webp'].includes(file.type),
          'format',
          'Choisissez une image PNG, JPEG ou WebP de 4 Mo maximum.',
        )
        try {
          const raw = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 24000000 })
          if (!['png', 'jpeg', 'webp'].includes((await raw.metadata()).format)) throw Error()
          image = await raw
            .rotate()
            .resize(1000, 1000, { fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 78 })
            .toBuffer()
        } catch {
          requireThat(false, 'image', 'Image illisible ou trop grande.')
        }
      }
      await db.query(
        `INSERT INTO destiny_steps(dossier,ordinal,token,scene,location,title,story,mode,followup,image) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
 ON CONFLICT(dossier,ordinal) DO UPDATE SET scene=excluded.scene,location=excluded.location,title=excluded.title,story=excluded.story,mode=excluded.mode,followup=excluded.followup,image=CASE WHEN $11 THEN NULL ELSE coalesce(excluded.image,destiny_steps.image) END`,
        [
          id,
          k,
          randomBytes(12).toString('hex').toUpperCase(),
          field(f, 'scene', 120),
          field(f, 'location', 300),
          field(f, 'title', 120),
          field(f, 'story', 4000),
          f.mode,
          field(f, 'followup', 1000, false),
          image,
          f.clear === 'oui',
        ],
      )
    } else if (op === 'effectuer' && r.director && d.state === 'live') {
      requireThat(
        await one(
          db,
          `UPDATE destiny_steps s SET handled_by=$3 WHERE dossier=$1 AND ordinal::text=$2 AND followup<>'' AND handled_by IS NULL AND EXISTS (SELECT 1 FROM destiny_finds f WHERE f.dossier=s.dossier AND f.ordinal=s.ordinal) RETURNING ordinal`,
          [id, f.ordinal, a.id],
        ),
        'suite',
        'Aucune suite en attente.',
      )
    } else {
      const state =
        op === 'soumettre' && draft
          ? 'review'
          : r.director && d.state === 'review' && op === 'renvoyer'
            ? 'draft'
            : r.director && d.state === 'review' && op === 'lancer'
              ? 'live'
              : r.director && d.state === 'live' && op === 'cloturer'
                ? 'closed'
                : ''
      requireThat(state, 'transition', 'Cette transition est interdite.')
      if (state === 'closed')
        requireThat(
          !(await one(
            db,
            `SELECT 1 FROM destiny_steps s JOIN destiny_finds f USING(dossier,ordinal) WHERE dossier=$1 AND followup<>'' AND handled_by IS NULL`,
            [id],
          )),
          'suites',
          'Traitez les suites en attente avant de clôturer.',
        )
      await db.query('UPDATE destiny_cases SET state=$2 WHERE id=$1', [id, state])
    }
    await db.query('UPDATE destiny_cases SET revision=revision+1,updated_at=now() WHERE id=$1', [id])
  }
  await db.query('INSERT INTO destiny_log(dossier,actor,action) VALUES($1,$2,$3)', [
    id,
    a.id,
    op + (['etape', 'effectuer'].includes(op) ? ' · ' + Number(f.ordinal) : ''),
  ])
  await audit(db, a.id, 'destinées.' + op, id)
  return cabinet + '?dossier=' + id
}
