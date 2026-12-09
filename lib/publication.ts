import { oracleSection } from './oracle-manifest'
import { privateReference, publicRuleEdition } from './rulebook'
import { books } from './catalogue'
import { one, permit, field, requireThat, audit, type Actor, type Db, type Fields } from './db'
export async function canonEdit(db: Db, a: Actor, f: Fields) {
  await permit(db, a, 'canon')
  const book = (await books()).find((b) => b.slug === f.livre)
  requireThat(book, 'livre', 'Choisissez un ouvrage de l’édition publique.')
  const current = await one(
    db,
    "SELECT version FROM canon_editions WHERE slug=$1 AND state='publié'",
    [book.slug],
  )
  const base = current?.version || 0
  if (f.choix === 'proposer') {
    requireThat(Number(f.base) === base, 'version_obsolète', 'La version publique a changé.')
    const n = await one(
      db,
      'SELECT coalesce(max(version),0)+1 AS v FROM canon_editions WHERE slug=$1',
      [book.slug],
    )
    const raw = field(f, 'texte', 200000)
    if (book.category === 'guide')
      requireThat(
        !privateReference.test(raw + '\n' + f.titre),
        'édition',
        'Reformulez les références extérieures au règlement public.',
      )
    const body = raw
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => (x.startsWith('# ') ? ['h', x.slice(2)] : ['p', x]))
    await db.query(
      "INSERT INTO canon_editions(slug,version,base,title,body,state,author) VALUES($1,$2,$3,$4,$5,'soumis',$6)",
      [book.slug, n!.v, base, field(f, 'titre', 180), JSON.stringify(body), a.id],
    )
  } else {
    const edit = await one(
      db,
      "SELECT * FROM canon_editions WHERE slug=$1 AND version=$2 AND state='soumis'",
      [book.slug, Number(f.version)],
    )
    requireThat(
      edit && edit.base === base && edit.author !== a.id,
      'relecture',
      'Une autre personne habilitée doit valider la version courante.',
    )
    requireThat(['publier', 'refuser'].includes(f.choix), 'décision', 'Décision inconnue.')
    if (f.choix === 'publier' && book.category === 'guide')
      requireThat(
        !privateReference.test(edit.title) &&
          !edit.body.some(([, t]: string[]) => privateReference.test(t)),
        'édition',
        'Révisez cette proposition avant publication dans le règlement public.',
      )
    if (f.choix === 'publier') {
      const proposed = field(f,'sections_oracle',12000,false).split('\n').map(line=>line.trim()).filter(Boolean)
      requireThat(proposed.length<=100 && new Set(proposed).size===proposed.length,
        'édition','Renseignez au plus cent intertitres distincts pour l’Oracle.')
      const edition = book.category==='guide' ? publicRuleEdition(book,edit.title,edit.body) : edit
      for (const heading of proposed) {
        const section = edition && heading.length<=300 && oracleSection({...book,body:edition.body},heading)
        requireThat(section,'édition','Intertitre absent, vide ou ambigu dans cette édition : '+heading)
        await db.query(
          'INSERT INTO oracle_book_sections(slug,version,heading,fingerprint) VALUES($1,$2,$3,$4)',
          [book.slug,edit.version,heading,section.fingerprint],
        )
      }
      await db.query("UPDATE canon_editions SET state='archivé' WHERE slug=$1 AND state='publié'", [
        book.slug,
      ])
    }
    await db.query(
      'UPDATE canon_editions SET state=$3,reviewer=$4,updated_at=now() WHERE slug=$1 AND version=$2',
      [book.slug, edit.version, f.choix === 'publier' ? 'publié' : 'refusé', a.id],
    )
  }
  await audit(db, a.id, 'canon.' + f.choix, book.slug)
}
