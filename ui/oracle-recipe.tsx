import { reviewSimulation, reviewModel } from '../lib/review-target'
import { oracleComposedVersion } from '../lib/oracle-voice-style'
import { currentSanctuaryNotice, oraclePreference, sanctuaryGeminiConfig } from '../lib/oracle-sanctuary'
import { oracleBudgetPolicy, oracleResonances } from '../lib/oracle-budget'
import { OracleSky } from './oracle-sky'
import { randomUUID } from 'node:crypto'
import { pool, type Actor } from '../lib/db'
import { oracleAccess, oracleAccessNotices, oraclePath, oraclePreview, oracleRecueil } from '../lib/oracle-recipe'
import { oracleTransmissible } from '../lib/oracle-recipe'
import { oracleSuggestions } from '../lib/oracle-voice'
import { oracleComposedByAI } from '../lib/oracle-voice-style'
import { OracleVerse } from './oracle-verse'
import { revelationsPath } from '../lib/oracle-revelations'
import { Btn, Form, LinkBtn, Page, Panel, type Search } from './shared'

const paths = [
  ['Couronne et institutions', ['couronne', 'imperium']],
  ['Maisons et serments', ['maison', 'serment']],
  ['Métiers et chevalerie', ['métier', 'chevalerie']],
  ['Horizons et expéditions', ['expédition', 'horizon']],
  ['Aura et mémoire', ['aura', 'memoire']],
  ['Souffle et méditation', ['souffle', 'sens']],
] as const

const suggestions = {
  ...oracleSuggestions,
  serment:'Que vaut un serment quand la loyauté et la justice s’opposent ?',
  horizon:'Comment choisir entre le foyer et les étoiles ?',
  memoire:'Que peut-on transmettre quand on a tout perdu ?',
}

export async function OracleRecipe({ a, q }: { a: Actor; q: Search }) {
  const db = pool()
  const access = await oracleAccess(db,a)
  if (access.status!=='ouvert') {
    const notice=oracleAccessNotices[access.status]
    return <Page title="L’Oracle" hideBanner>
      <OracleSky compact title="L’Oracle" caption="Au cœur du Nexus"/>
      <Panel title={notice.title} id="oracle-acces">
        <p role="status">{notice.text}</p>
        <p>Aucun métier, titre de noblesse ou mandat religieux particulier n’est requis pour un personnage joueur admissible.</p>
        <div className="actions">
          <LinkBtn href={notice.href}>{notice.action}</LinkBtn>
          {process.env.OUTRECIEL_V51_EDITORIAL==='1' && <LinkBtn quiet href="/bibliotheque/ecritures">Lire les Saintes Écritures</LinkBtn>}
        </div>
      </Panel>
    </Page>
  }
  const reader=access.reader
  const suggestion = Object.hasOwn(suggestions,q.question)
    ? suggestions[q.question as keyof typeof suggestions] : ''
  const collection = q.vue==='versets'
  const mode = !collection && (await oracleBudgetPolicy(db)).mode
  const suspended = mode==='suspendue'
  const config = sanctuaryGeminiConfig()
  const notice = currentSanctuaryNotice()
  const aiAvailable = Boolean(config)
  const simulated = reviewSimulation() && config?.model===reviewModel
  const preference = aiAvailable ? await oraclePreference(db,a.id) : undefined
  const gemini = mode==='active' && preference===true
  const resonances = gemini && config ? await oracleResonances(db,a.id,config) : undefined
  const verses = collection ? await oracleRecueil(db,reader.person) : []
  const preview = !collection && q.verset ? await oraclePreview(db,reader.person,q.verset) : undefined
  return <Page title={collection?'Mon recueil':'L’Oracle'} hideBanner>
    {collection && <OracleSky compact title="Mon recueil" caption="L’Oracle · Archives privées"/>}
    {collection ? <Panel title="Versets conservés">
      <p>Vous seul avez accès à ce recueil.</p>
      {!verses.length && <p>Les versets que vous choisirez de garder paraîtront ici. <a href={oraclePath}>Interroger l’Oracle</a></p>}
      {verses.map(verse => <section key={verse.id} className="record">
        <OracleVerse {...verse}/>
        {oracleTransmissible(verse) && <div className="actions">
          <a href={'/jeu/correspondances?onglet=rediger&verset='+verse.id}>Transmettre la Parole</a>
          <a href={revelationsPath+'?verset='+verse.id}>Proposer une révélation</a>
        </div>}
        <Form action="oracle" back={oraclePath+'?vue=versets'} values={{operation:'supprimer',id:verse.id}}>
          <Btn quiet>Retirer du recueil</Btn>
        </Form>
      </section>)}
    </Panel> : <>
      <div className="oracle-sanctuary">
        <div className="oracle-audience">
          <OracleSky title="L’Oracle" caption="Au cœur du Nexus"/>
          <Panel title="Confier une question">
            {simulated && <p role="status">Mode de démonstration · assistance IA simulée localement.</p>}
            {suspended ? <p>Les nouvelles consultations sont suspendues. Votre recueil reste accessible.</p> :
            <Form action="oracle" back={oraclePath} values={{operation:'interroger',id:randomUUID()}}>
              <label htmlFor="oracle-question">Que souhaites-tu connaître, enfant du Souffle ?</label>
              <textarea id="oracle-question" name="question" defaultValue={suggestion}
                rows={3} maxLength={1000} placeholder="Confie ici ta question au Nexus…" required />
              <div className="actions">
                <Btn>Interroger l’Oracle</Btn>
                {gemini && <button className="button secondary" name="mode" value="chroniques">Consulter les Chroniques</button>}
              </div>
            </Form>}
          </Panel>
        </div>
        <details className="oracle-preferences" open={aiAvailable && mode==='active' && preference===undefined}>
          <summary>À propos de l’Oracle · Préférences · Confidentialité</summary>
          <h3>À propos de l’Oracle</h3>
          <p>L’Oracle est un personnage fictif d’Outreciel.{aiAvailable && (simulated ? ' Dans cette démonstration, une réponse locale reproduit le parcours de l’assistance IA.' : ' Avec votre accord, l’intelligence artificielle Google Gemini compose des versets à partir de votre question et, si nécessaire, des connaissances de notre univers.')}</p>
          {simulated && <p>Simulation de revue : aucune requête Gemini, aucune transmission à un service d’IA, aucun jeton facturé.</p>}
          {aiAvailable && !simulated && <p>Seules les informations nécessaires sont transmises à Google Cloud et traitées dans l’Union européenne. Ne partagez aucune donnée personnelle ou confidentielle.</p>}
          <p>Vous avez 15 minutes pour inscrire un verset dans votre recueil. Passé ce délai, les versets non enregistrés deviennent indisponibles.</p>
          {aiAvailable && <>
            <p>{simulated?'Les réponses simulées sont identifiées.':'Les réponses générées par IA sont identifiées.'} Vous pouvez retirer votre accord à tout moment, sans interrompre une génération déjà engagée.</p>
            <Form action="oracle" back={oraclePath} values={{operation:'préférence',notice}}>
              <div className="actions">
                {preference!==true && <Btn quiet choice="activer">Activer l’assistance IA</Btn>}
                {preference!==false && <Btn quiet choice="désactiver">{preference===true ? 'Désactiver l’assistance IA' : 'Continuer sans assistance IA'}</Btn>}
              </div>
            </Form>
          </>}
          {preview && oracleComposedByAI(preview) && <p>{oracleComposedVersion(preview.version)?.model===reviewModel?'Le verset affiché est une simulation locale, sans appel Gemini.':'Le verset affiché a été composé avec Google Gemini.'}</p>}
          <a href="/confidentialite#article-11">Politique de confidentialité</a>
        </details>
        {preview && <Panel title="La Parole de l’Oracle" id="parole">
          <OracleVerse {...preview}/>
          {preview.canSave && <Form action="oracle" back={oraclePath+'?verset='+q.verset} values={{operation:'conserver',id:q.verset}}>
            <Btn>Inscrire dans mon recueil</Btn>
          </Form>}
        </Panel>}
        {q.verset && !preview && <p role="status">Ce verset est indisponible. Vous pouvez interroger de nouveau l’Oracle.</p>}
        <Panel title="Les chemins de la connaissance">
          <div className="oracle-paths">
            {paths.map(([name, keys]) => <section key={name}>
              <h3>{name}</h3>
              <ul>{keys.map(key => <li key={key}>
                <a href={oraclePath+'?question='+encodeURIComponent(key)+'#oracle-question'}>{suggestions[key]}</a>
              </li>)}</ul>
            </section>)}
          </div>
        </Panel>
        {resonances && <p className="oracle-provenance">Oracle · assistance IA · {resonances.paused
          ? 'Compositions temporairement indisponibles'
          : `Résonances disponibles aujourd’hui · ${resonances.available}`}</p>}
      </div>
    </>}
    <p className="actions"><a href="/aide">Aide et sécurité</a></p>
  </Page>
}
