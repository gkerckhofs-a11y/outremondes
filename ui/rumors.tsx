import { notFound } from 'next/navigation'
import { allowed, one, pool, rows, type Actor } from '../lib/db'
import { rumorReader } from '../lib/rumors'
import { Area, Btn, Form, Input, Page, Panel } from './shared'
export async function Rumors({ a, staff = false }: { a: Actor; staff?: boolean }) {
  const db = pool(),
    reader = await rumorReader(db, a.id)
  if (staff ? !(await allowed(db, a, 'modération')) : !reader) notFound()
  const back = staff ? '/regie/rumeurs' : '/jeu/rumeurs'
  const pages = await rows(
    db,
    `SELECT r.id,r.body,r.state,s.pseudonym FROM rumor_pages r JOIN rumor_signatures s USING(person)
    WHERE r.state=ANY($1) AND ($2 OR NOT EXISTS(SELECT 1 FROM rumor_blocks b WHERE b.owner=$3 AND b.signature=r.person)) ORDER BY r.published_at DESC NULLS FIRST,r.id`,
    [staff ? ['soumis', 'publié'] : ['publié'],staff,a.id],
  )
  const blocked=staff?[]:await rows(db,'SELECT b.id,s.pseudonym FROM rumor_blocks b JOIN rumor_signatures s ON s.person=b.signature WHERE b.owner=$1',[a.id])
  const signature =
    reader && (await one(db, 'SELECT pseudonym FROM rumor_signatures WHERE person=$1', [reader.id]))
  return (
    <Page
      title="Le Livre des rumeurs"
      kicker={staff ? 'Modération' : 'Vie de cour'}
      intro="À la cour, chaque feuillet porte un nom d’emprunt. À vous de démêler la confidence de la calomnie."
    >
      {!staff && reader?.profession === 'COURTISAN' && (
        <Panel title="Proposer un feuillet">
          <Form action="rumeurs" back={back} values={{ operation: 'proposer' }}>
            {signature ? (
              <p>Votre signature · {signature.pseudonym}</p>
            ) : (
              <Input label="Nom de plume pour ce feuillet et les suivants" name="signature" max={64} required />
            )}
            <Area label="Texte du feuillet" name="texte" required />
            <Btn>Soumettre à la modération</Btn>
          </Form>
        </Panel>
      )}
      {!staff && (await allowed(db, a, 'modération')) && <a href="/regie/rumeurs">Modérer les feuillets</a>}
      {!staff&&blocked.length>0&&<details><summary>Signatures masquées ({blocked.length})</summary>{blocked.map(b=><Form key={b.id} action="rumeurs" back={back} values={{operation:'débloquer',id:b.id}}><span>{b.pseudonym}</span><Btn quiet>Réadmettre</Btn></Form>)}</details>}
      <Panel title={staff ? 'Feuillets à examiner' : 'Feuillets de la cour'}>
        {!pages.length && <p>{staff ? 'Aucun feuillet à examiner.' : 'La cour garde ses secrets pour l’instant.'}</p>}
        {pages.map((p) => (
          <article key={p.id} id={p.id}>
            <h3>{p.pseudonym}</h3>
            <p className="prose">{p.body}</p>
            {!staff&&<details><summary>Signalement et protection</summary><a href={'/aide?vue=signalement&ref='+encodeURIComponent('/jeu/rumeurs#'+p.id)+'#retour'}>Signaler ce feuillet</a>{signature?.pseudonym!==p.pseudonym&&<Form action="rumeurs" back={back} values={{operation:'bloquer',id:p.id}}><Btn quiet>Masquer cette signature</Btn></Form>}</details>}
            {staff && (
              <>
                <p>{p.state}</p>
                {(p.state === 'soumis' ? ['publier', 'retirer'] : ['retirer']).map((op) => (
                  <Form key={op} action="rumeurs" back={back} values={{ id: p.id, operation: op }}>
                    <Btn>{op === 'publier' ? 'Publier' : 'Retirer'}</Btn>
                  </Form>
                ))}
              </>
            )}
          </article>
        ))}
      </Panel>
    </Page>
  )
}
