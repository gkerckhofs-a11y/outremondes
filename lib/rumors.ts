import { audit, field, one, permit, requireThat, type Actor, type Db, type Fields } from './db'

export const rumorReader = (db: Db, account: string) =>
  one(db, "SELECT id,profession FROM people WHERE account=$1 AND state='actif'", [account])

export async function rumorAction(db: Db, actor: Actor, f: Fields) {
  if (f.operation === 'proposer') {
    const p = await rumorReader(db, actor.id)
    requireThat(p?.profession === 'COURTISAN', 'métier', 'Seul un Courtisan peut signer un feuillet.')
    const body = field(f, 'texte', 1800)
    requireThat(body.length >= 5, 'texte', 'Le feuillet doit contenir au moins cinq caractères.')
    if (!(await one(db, 'SELECT 1 FROM rumor_signatures WHERE person=$1', [p.id]))) {
      const name = field(f, 'signature', 64)
      requireThat(
        name.length >= 2 &&
          !(await one(db, 'SELECT 1 FROM rumor_signatures WHERE lower(pseudonym)=lower($1)', [name])),
        'signature',
        'Choisissez un pseudonyme disponible.',
      )
      await db.query('INSERT INTO rumor_signatures(person,pseudonym) VALUES($1,$2)', [p.id, name])
    }
    await db.query('INSERT INTO rumor_pages(person,body) VALUES($1,$2)', [p.id, body])
    return
  }
  await permit(db, actor, 'modération')
  requireThat(['publier', 'retirer'].includes(f.operation), 'opération', 'Décision inconnue.')
  const changed = await db.query(
    `UPDATE rumor_pages SET state=$2,published_at=CASE WHEN $2='publié' THEN now() ELSE published_at END
    WHERE id::text=$1 AND state=ANY($3) RETURNING id`,
    [
      f.id,
      f.operation === 'publier' ? 'publié' : 'retiré',
      f.operation === 'publier' ? ['soumis'] : ['soumis', 'publié'],
    ],
  )
  requireThat(changed.rowCount === 1, 'état', 'Ce feuillet a déjà été traité.')
  await audit(db, actor.id, 'modération du Livre des rumeurs', changed.rows[0].id, f.operation)
}
