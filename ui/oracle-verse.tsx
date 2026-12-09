import type { OracleAnswer } from '../lib/oracle-corpus'

export function OracleVerse({ title, lines, sources, kind }: OracleAnswer) {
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
    </> : <>
      {lines.map((line,i) => <p key={i}>{line}</p>)}
      {kind==='aide' && <p><a href="/aide">Aide et contact</a></p>}
    </>}
  </article>
}

