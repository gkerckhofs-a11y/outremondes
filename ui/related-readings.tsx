import type { Reading } from '../lib/related-readings'

const groups = [
  ['monde', 'Dans le Monde'],
  ['regles', 'Dans les règles'],
  ['fiches', 'Métiers et compétences'],
] as const

export function RelatedReadings({
  links = [],
  compact = false,
  title = 'Lectures liées',
}: {
  links?: Reading[]
  compact?: boolean
  title?: string
}) {
  if (!links.length) return null
  const content = (
    <nav className="reading-destinations" aria-label={title}>
      {groups.map(([group, label]) => {
        const entries = links.filter((link) => link.group === group)
        if (!entries.length) return null
        return (
          <div key={group}>
            <strong>{label}</strong>
            <ul>
              {entries.map((link) => (
                <li key={link.href}>
                  <a href={link.href}>{link.label}</a>
                  {link.source && <small>{link.source}</small>}
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </nav>
  )
  return compact ? (
    <details className="related-readings">
      <summary>{title}</summary>
      {content}
    </details>
  ) : (
    <section className="related-readings">
      <h3>{title}</h3>
      {content}
    </section>
  )
}
