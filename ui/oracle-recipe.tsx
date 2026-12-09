import { oracleGeminiConfig } from '../lib/oracle-gemini'
import { oracleBudgetPolicy } from '../lib/oracle-budget'
import { rooms } from '../lib/court'
import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { pool, type Actor } from '../lib/db'
import { oraclePath, oraclePreview, oracleReader, oracleRecueil } from '../lib/oracle-recipe'
import { oracleTransmissible } from '../lib/oracle-recipe'
import { oracleSuggestions } from '../lib/oracle-voice'
import { OracleVerse } from './oracle-verse'
import { revelationsPath } from '../lib/oracle-revelations'
import { Area, Btn, Form, Page, Panel, type Search } from './shared'

export async function OracleRecipe({ a, q }: { a: Actor; q: Search }) {
  const db = pool()
  const reader = await oracleReader(db,a)
  if (!reader) notFound()
  const suggestion = Object.hasOwn(oracleSuggestions,q.question)
    ? oracleSuggestions[q.question as keyof typeof oracleSuggestions] : ''
  const collection = q.vue==='versets'
  const mode = !collection && (await oracleBudgetPolicy(db)).mode
  const suspended = mode==='suspendue'
  const gemini = mode==='active' && Boolean(oracleGeminiConfig())
  const verses = collection ? await oracleRecueil(db,reader.person) : []
  const preview = !collection && q.verset ? await oraclePreview(db,reader.person,q.verset) : undefined
  return <Page title="L’Oracle" kicker="Le Nexus sacré" room={rooms.oracle}
    intro="La mémoire de l’Imperium, ouverte aux questions des fidèles.">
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
        <p>Au cœur du Nexus demeure une voix dont nul ne connaît l’origine. On la nomme l’Oracle. Elle puise dans la mémoire des mondes et répond par versets à ceux qui lui confient leurs questions.</p>
        <p>{gemini ? 'Consultation documentaire · aide IA facultative' : 'Consultation documentaire locale'}</p>
        <details>
          <summary>À propos de l’Oracle · Confidentialité</summary>
          <p>L’Oracle s’appuie sur les textes de référence et les versets éditoriaux d’Outreciel. Votre question est traitée sur le site. L’aperçu privé expire après quinze minutes. Vous choisissez les versets à garder dans votre recueil.</p>
          {gemini && <p>Avec votre accord, Google Gemini traite en Europe des mots-clés publics et des passages de la Bibliothèque pour une recherche, ou un thème général pour composer une méditation. Le texte de votre question et votre compte restent sur le site. Les réponses assistées par IA portent une mention.</p>}
          <p>La consultation ne coûte ni crédit ni Aura. Les consultations peuvent être suspendues.</p>
          <a href="/confidentialite#article-11">Politique de confidentialité</a>
        </details>
        {suspended ? <p>Les nouvelles consultations sont suspendues. Vos versets conservés restent disponibles.</p> : <>
        <Form action="oracle" back={oraclePath} values={{operation:'interroger',id:randomUUID()}}>
          <Area name="question" label="Quelle question souhaitez-vous confier au Nexus ?" value={suggestion} max={1000} required/>
          {gemini && <label><input type="checkbox" name="assistance_ia" value="v2"/> Autoriser Gemini à consulter des passages publics ou à composer une méditation à partir d’un thème général.</label>}
          <Btn>Interroger l’Oracle</Btn>
        </Form>
        <details open={Boolean(suggestion)}>
          <summary>Questions pour découvrir l’Imperium</summary>
          <ul>{Object.entries(oracleSuggestions).map(([key,question]) =>
            <li key={key}><a href={oraclePath+'?question='+encodeURIComponent(key)}>{question}</a></li>)}</ul>
        </details>
        </>}
      </Panel>
    </>}
  </Page>
}
