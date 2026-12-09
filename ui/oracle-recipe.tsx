import { oracleBudgetPolicy } from '../lib/oracle-budget'
import { rooms } from '../lib/court'
import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { pool, type Actor } from '../lib/db'
import { oraclePath, oraclePreview, oracleQuestion, oracleReader, oracleRecueil } from '../lib/oracle-recipe'
import { oracleTransmissible } from '../lib/oracle-recipe'
import { OracleVerse } from './oracle-verse'
import { revelationsPath } from '../lib/oracle-revelations'
import { Area, Btn, Form, Page, Panel, type Search } from './shared'

export async function OracleRecipe({ a, q }: { a: Actor; q: Search }) {
  const db = pool()
  const reader = await oracleReader(db,a)
  if (!reader) notFound()
  const collection = q.vue==='versets'
  const suspended = !collection && (await oracleBudgetPolicy(db)).mode==='suspendue'
  const verses = collection ? await oracleRecueil(db,reader.person) : []
  const preview = !collection && q.verset ? await oraclePreview(db,reader.person,q.verset) : undefined
  return <Page title="L’Oracle" kicker="Le Nexus sacré" room={rooms.oracle}
    intro="Confiez votre question au Nexus. L’Oracle répond à la lumière des textes de l’Imperium.">
    <nav className="oracle-tabs" aria-label="L’Oracle">
      <a href={oraclePath} aria-current={collection ? undefined : 'page'}>Interroger</a>
      <a href={oraclePath+'?vue=versets'} aria-current={collection ? 'page' : undefined}>Mes versets</a>
      <a href={revelationsPath}>Livre des Révélations</a>
      <a href="/aide">Aide hors jeu</a>
    </nav>
    {collection ? <Panel title="Mes versets">
      <p>Ce recueil est privé.</p>
      {!verses.length && <p>Votre recueil est vide.</p>}
      {verses.map(verse => <section key={verse.id} className="record">
        <OracleVerse {...verse}/>
        {oracleTransmissible(verse) && <div className="actions">
          <a href={'/jeu/correspondances?onglet=rediger&verset='+verse.id}>Transmettre par missive</a>
          <a href={revelationsPath+'?verset='+verse.id}>Soumettre ce verset</a>
        </div>}
        <Form action="oracle" back={oraclePath+'?vue=versets'} values={{operation:'supprimer',id:verse.id}}>
          <Btn quiet>Retirer du recueil</Btn>
        </Form>
      </section>)}
    </Panel> : <>
      {preview && <Panel title="Réponse de l’Oracle">
        <OracleVerse {...preview}/>
        {preview.canSave && <Form action="oracle" back={oraclePath+'?verset='+q.verset} values={{operation:'conserver',id:q.verset}}>
          <Btn>Conserver dans Mes versets</Btn>
        </Form>}
      </Panel>}
      {q.verset && !preview && <p>Ce verset est indisponible. Vous pouvez interroger l’Oracle à nouveau.</p>}
      <Panel title="Interroger le Nexus">
        <p>La consultation est gratuite. Votre question ne sera pas conservée.</p>
        {suspended ? <p>Les nouvelles consultations sont suspendues. Vos versets conservés restent disponibles.</p> : <>
        <Form action="oracle" back={oraclePath} values={{operation:'interroger',id:randomUUID()}}>
          <Area name="question" label="Quelle question souhaitez-vous confier au Nexus ?" max={1000} required/>
          <Btn>Interroger l’Oracle</Btn>
        </Form>
        <Form action="oracle" back={oraclePath} values={{operation:'interroger',id:randomUUID(),question:oracleQuestion}}>
          <Btn quiet>{oracleQuestion}</Btn>
        </Form>
        </>}
      </Panel>
    </>}
  </Page>
}
