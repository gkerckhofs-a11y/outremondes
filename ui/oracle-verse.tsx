import { reviewModel } from '../lib/review-target'
import { oracleCadence, oracleComposedByAI, oracleComposedVersion } from '../lib/oracle-voice-style'
import type { OracleAnswer } from '../lib/oracle-corpus'

const label = {
  simulation:'Verset simulé',
  verset:'Verset de l’Oracle',
  documentaire:'Extrait des archives',
  citation:'Citation des Saintes Écritures',
  synthèse:'Parole des Chroniques',
  méditation:'Méditation de l’Oracle',
  inconnu:'Le silence des archives',
  aide:'Aide et sécurité',
}

export function OracleVerse({ title, lines, sources, kind, version }: OracleAnswer) {
  const composed = ['simulation','verset','synthèse','méditation','inconnu'].includes(kind)
  const generated = oracleComposedVersion(version)
  const withFacts = generated?.mode==='documentaire' || generated?.mode==='mixte'
  const scriptureReading = generated?.mode==='lecture-scripturaire'
  const scriptureMeditation = generated?.mode==='méditation-scripturaire'
  const localReading = version.startsWith('lecture-souffle:')
  const coda = !localReading && (kind==='documentaire' || kind==='synthèse') && sources.some(source=>source.available!==false)
    ? oracleCadence(sources).coda : undefined
  const aiText = oracleComposedByAI({kind,version})
  const simulated=generated?.model===reviewModel
  const provenanceType = simulated ? 'simulation' : aiText ? 'ai-generated' : kind==='synthèse' ? 'ai-selection' : kind==='citation' ? 'citation' : kind==='aide' ? undefined : 'local'
  const provenance = simulated ? 'Simulation locale · aucun appel à Gemini' : aiText ? undefined
    : kind==='synthèse' ? 'Passages sélectionnés avec assistance IA'
    : kind==='citation' ? 'Texte fondateur homologué'
    : kind==='aide' ? undefined : 'Réponse locale'
  return <article className="oracle-verset" data-oracle-provenance={provenanceType} data-oracle-mode={generated?.mode ?? kind} data-oracle-version={generated ? version : undefined}>
    <h3>{title}</h3>
    {kind!=='aide' && <p>{scriptureReading || localReading ? 'Lecture proposée des Écritures'
      : scriptureMeditation ? 'Méditation de l’Oracle autour des Écritures'
      : withFacts ? 'Faits des Chroniques et réflexion de l’Oracle'
      : kind==='citation' && sources[0]?.key?.startsWith('ecriture-commun-') ? 'Citation des Chants des Trois Lampes'
      : label[kind]}</p>}
    {composed ? <ol>{lines.map((line,i) => <li key={i}>
      {generated && i===generated.protectedLines && (withFacts || scriptureReading || scriptureMeditation) &&
        <strong>{scriptureReading ? 'Interprétation · ' : scriptureMeditation ? 'Méditation · ' : 'Réflexion · '}</strong>}{line}
    </li>)}</ol>
      : kind==='aide' ? lines.map((line,i) => <p key={i}>{line}</p>)
      : localReading ? <>
        <blockquote>{lines.filter(line=>line.startsWith('« ')).map((line,i)=><p key={i}>{line}</p>)}</blockquote>
        {lines.filter(line=>!line.startsWith('« ')).map((line,i)=><p key={i}>{line}</p>)}
      </> : <blockquote>{lines.map((line,i) => <p key={i}>{line}</p>)}</blockquote>}
    {coda && <p className="oracle-coda">{coda}</p>}
    {sources.length>0 && <ul className="oracle-sources">{sources.map(source => <li key={source.key ?? source.href}>
      {source.available===false ? <span>{source.label} (édition signalée indisponible)</span>
        : <a href={source.href}>{source.label}</a>}
    </li>)}</ul>}
    {provenance && <p className="oracle-provenance">{provenance}</p>}
    {kind==='aide' && <p><a href="/aide">Aide et contact</a></p>}
  </article>
}
