import { geminiMeditationPrefix, oracleCadence } from '../lib/oracle-voice-style'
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
  const provenance = kind==='méditation' && version.startsWith(geminiMeditationPrefix)
    ? 'Texte généré par IA · non canonique'
    : kind==='synthèse' ? 'Passages sélectionnés avec assistance IA' : undefined
  return <article className="oracle-verset">
    <h3>{title}</h3>
    {kind!=='aide' && <p>{label[kind]}</p>}
    {composed ? <ol>{lines.map((line,i) => <li key={i}>{line}</li>)}</ol>
      : kind==='aide' ? lines.map((line,i) => <p key={i}>{line}</p>)
      : <blockquote>{lines.map((line,i) => <p key={i}>{line}</p>)}</blockquote>}
    {coda && <p className="oracle-coda">{coda}</p>}
    {sources.length>0 && <ul className="oracle-sources">{sources.map(source => <li key={source.href}>
      {source.available===false ? <span>{source.label} (édition signalée indisponible)</span>
        : <a href={source.href}>{source.label}</a>}
    </li>)}</ul>}
    {provenance && <p className="oracle-provenance" data-oracle-provenance={kind==='synthèse' ? 'ai-selection' : 'ai-generated'}>{provenance}</p>}
    {kind==='aide' && <p><a href="/aide">Aide et contact</a></p>}
  </article>
}
