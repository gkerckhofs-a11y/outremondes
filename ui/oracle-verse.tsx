import { geminiMeditationPrefix, oracleCadence, oracleComposedVersion } from '../lib/oracle-voice-style'
import type { OracleAnswer } from '../lib/oracle-corpus'

const label = {
  simulation:'Verset simulé',
  verset:'Verset de l’Oracle',
  documentaire:'Extrait documentaire',
  citation:'Citation des Saintes Écritures',
  synthèse:'Parole des Chroniques',
  méditation:'Méditation de l’Oracle',
  inconnu:'Limite documentaire',
  aide:'Aide hors jeu',
}

export function OracleVerse({ title, lines, sources, kind, version }: OracleAnswer) {
  const composed = ['simulation','verset','synthèse','méditation','inconnu'].includes(kind)
  const coda = (kind==='documentaire' || kind==='synthèse') && sources.some(source=>source.available!==false)
    ? oracleCadence(sources).coda : undefined
  const generated = oracleComposedVersion(version)
  const withFacts = generated?.mode==='documentaire' || generated?.mode==='mixte'
  const aiText = Boolean(generated) || kind==='méditation' && version.startsWith(geminiMeditationPrefix)
  const provenanceType = aiText ? 'ai-generated' : kind==='synthèse' ? 'ai-selection' : kind==='citation' ? 'citation' : kind==='aide' ? undefined : 'local'
  const provenance = withFacts ? 'Faits homologués · réflexion composée avec l’IA'
    : aiText ? undefined
    : kind==='synthèse' ? 'Passages sélectionnés avec assistance IA'
    : kind==='citation' ? 'Texte fondateur homologué'
    : kind==='aide' ? undefined : 'Réponse locale'
  return <article className="oracle-verset" data-oracle-provenance={provenanceType} data-oracle-mode={generated?.mode ?? kind} data-oracle-version={generated ? version : undefined}>
    <h3>{title}</h3>
    {kind!=='aide' && <p>{withFacts ? 'Faits des Chroniques et réflexion de l’Oracle' : label[kind]}</p>}
    {composed ? <ol>{lines.map((line,i) => <li key={i}>
      {withFacts && i===generated.protectedLines && <strong>Réflexion · </strong>}{line}
    </li>)}</ol>
      : kind==='aide' ? lines.map((line,i) => <p key={i}>{line}</p>)
      : <blockquote>{lines.map((line,i) => <p key={i}>{line}</p>)}</blockquote>}
    {coda && <p className="oracle-coda">{coda}</p>}
    {sources.length>0 && <ul className="oracle-sources">{sources.map(source => <li key={source.key ?? source.href}>
      {source.available===false ? <span>{source.label} (édition signalée indisponible)</span>
        : <a href={source.href}>{source.label}</a>}
    </li>)}</ul>}
    {provenance && <p className="oracle-provenance">{provenance}</p>}
    {kind==='aide' && <p><a href="/aide">Aide et contact</a></p>}
  </article>
}
