import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { pool, type Actor } from '../lib/db'
import { oraclePath, oraclePreview, oracleQuestion, oracleReader, oracleRecueil } from '../lib/oracle-recipe'
import type { OracleAnswer } from '../lib/oracle-corpus'
import { Area, Btn, Form, Page, Panel, type Search } from './shared'

function Verse({ title, lines, sources, kind }: OracleAnswer) {
  return <article className="oracle-verset">
    <h3>{title}</h3>
    {sources.length>0 ? <>
      <p>{kind==='simulation' ? 'Verset simulé' : kind==='citation' ? 'Citation des Saintes Écritures' : 'Extrait documentaire'}</p>
      {kind==='simulation' ? <ol>{lines.map((line,i) => <li key={i}>{line}</li>)}</ol>
        : <blockquote>{lines.map((line,i) => <p key={i}>{line}</p>)}</blockquote>}
      <ul className="oracle-sources">{sources.map(source => <li key={source.href}>
        {source.available===false ? <span>{source.label} (édition signalée indisponible)</span>
          : <a href={source.href}>{source.label}</a>}
      </li>)}</ul>
    </> : <p>{lines[0]}</p>}
  </article>
}

export async function OracleRecipe({ a, q }: { a: Actor; q: Search }) {
  const db = pool()
  const reader = await oracleReader(db,a)
  if (!reader) notFound()
  const collection = q.vue==='versets'
  const verses = collection ? await oracleRecueil(db,reader.person) : []
  const preview = !collection && q.verset ? await oraclePreview(db,reader.person,q.verset) : undefined
  return <Page title="L’Oracle" kicker="Mon Nexus">
    <nav className="actions" aria-label="L’Oracle">
      <a href="/jeu/patrimoine">Mon Nexus</a>
      <a href={oraclePath} aria-current={collection ? undefined : 'page'}>Interroger</a>
      <a href={oraclePath+'?vue=versets'} aria-current={collection ? 'page' : undefined}>Mes versets</a>
    </nav>
    {collection ? <Panel title="Mes versets">
      <p>Ce recueil est privé.</p>
      {!verses.length && <p>Votre recueil est vide.</p>}
      {verses.map(verse => <section key={verse.id} className="record">
        <Verse {...verse}/>
        <Form action="oracle" back={oraclePath+'?vue=versets'} values={{operation:'supprimer',id:verse.id}}>
          <Btn quiet>Retirer du recueil</Btn>
        </Form>
      </section>)}
    </Panel> : <>
      {preview && <Panel title="Réponse de l’Oracle">
        <Verse {...preview}/>
        {preview.canSave && <Form action="oracle" back={oraclePath+'?verset='+q.verset} values={{operation:'conserver',id:q.verset}}>
          <Btn>Conserver dans Mes versets</Btn>
        </Form>}
      </Panel>}
      {q.verset && !preview && <p>Ce verset est indisponible. Vous pouvez interroger l’Oracle à nouveau.</p>}
      <Panel title="Interroger le Nexus">
        <p>Recette privée. L’Oracle cherche parmi les textes de référence. La consultation est gratuite et votre question ne sera pas enregistrée.</p>
        <Form action="oracle" back={oraclePath} values={{operation:'interroger',id:randomUUID()}}>
          <Area name="question" label="Quelle question souhaitez-vous confier au Nexus ?" max={1000} required/>
          <Btn>Interroger l’Oracle</Btn>
        </Form>
        <Form action="oracle" back={oraclePath} values={{operation:'interroger',id:randomUUID(),question:oracleQuestion}}>
          <Btn quiet>{oracleQuestion}</Btn>
        </Form>
      </Panel>
    </>}
  </Page>
}
