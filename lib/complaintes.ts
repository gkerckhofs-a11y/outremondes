import chants from '../data/complaintes-612.json'
import { publicWorks } from './community'
import { rows, one, permit, requireThat, audit, field, type Actor, type Fields, type Db } from './db'

// Les éditions fondatrices sont importées une seule fois. Un retrait ou une révision reste effectif.
export async function installComplaintes(db: Db) {
  const author = 'e1093910-5884-45e8-a3eb-8e14311e77d1'
  await db.query(
    `INSERT INTO accounts(id,email,alias,hash,kind,suspended,terms)
    VALUES($1,'edition-fondatrice@outreciel.invalid','Édition fondatrice','!','npc',true,'référence éditoriale')
    ON CONFLICT(id) DO NOTHING`,
    [author],
  )
  for (const chant of chants) {
    const created = await db.query(
      "INSERT INTO works(id,category,public_version) VALUES($1,'Complainte',1) ON CONFLICT(id) DO NOTHING RETURNING id",
      [chant.id],
    )
    if (!created.rowCount) continue
    await db.query(
      `INSERT INTO editions(work,version,author,title,body,sources,refs,state,published_at,wiki_author_name)
      VALUES($1,1,$2,$3,$4,$5,$6,'publié',now(),$7)`,
      [
        chant.id,
        author,
        chant.title,
        chant.body,
        chant.source,
        chant.refs,
        chant.source.split(' — ').at(-1)?.replace(/\.$/, ''),
      ],
    )
    await db.query(
      `INSERT INTO complainte_catalogue(work,composed,evoked,origin,themes,collections)
      VALUES($1,612,612,$2,$3,$4)`,
      [chant.id, chant.origin, chant.themes, chant.collections],
    )
  }
}

export const complainteQuery = `SELECT p.*, m.composed,m.evoked,m.origin,coalesce(m.themes,'{}') themes,
  coalesce(m.collections,'{}') collections FROM (${publicWorks} AND w.category='Complainte') p
  LEFT JOIN complainte_catalogue m ON m.work=p.id`
export const publicChants = (db: Db) => rows(db, complainteQuery + ' ORDER BY p.published_at DESC,p.id')

export async function editorialSettings(db: Db, a: Actor, f: Fields) {
  if (f.operation === 'classer') {
    await permit(db, a, 'éditer', 'arts')
    requireThat(
      await one(db, complainteQuery + ' WHERE p.id::text=$1', [f.oeuvre]),
      'œuvre',
      'Choisissez une complainte publiée.',
    )
    const list = (text: string) => [
      ...new Set(
        (text || '')
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ]
    const year = (s: string) => {
      if (!s) return null
      requireThat(/^\d{1,4}$/.test(s), 'date', 'Indiquez une année impériale ou laissez la date inconnue.')
      return Number(s)
    }
    await db.query(
      `INSERT INTO complainte_catalogue(work,composed,evoked,origin,themes,collections) VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT(work) DO UPDATE SET composed=excluded.composed,evoked=excluded.evoked,origin=excluded.origin,themes=excluded.themes,collections=excluded.collections`,
      [
        f.oeuvre,
        year(f.composition),
        year(f.epoque),
        field(f, 'origine', 160, false),
        list(field(f, 'genres', 250, false)),
        list(field(f, 'recueils', 350, false)),
      ],
    )
    await audit(db, a.id, 'classement d’une complainte', f.oeuvre)
    return
  }
  await permit(db, a, 'canon')
  if (f.operation === 'retirer') {
    await db.query('UPDATE imperial_dispatches SET withdrawn=true WHERE id::text=$1', [f.id])
  } else {
    requireThat(f.operation === 'programmer', 'opération', 'Opération inconnue.')
    const date = field(f, 'publication', 40)
    requireThat(
      /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(Z|[+-]\d\d:\d\d)$/.test(date) && Number.isFinite(Date.parse(date)),
      'date',
      'Indiquez un horaire ISO avec fuseau.',
    )
    await db.query(
      'INSERT INTO imperial_dispatches(id,title,body,publish_at,author) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING',
      [f.id, field(f, 'titre', 150), field(f, 'texte', 6000), date, a.id],
    )
  }
  await audit(db, a.id, 'actualité impériale ' + f.operation, f.id)
}
