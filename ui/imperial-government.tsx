import { pool, rows } from '../lib/db'
import { memberSql } from '../lib/politics'
import { Page, Panel } from './shared'

const offices = [
  { title: 'Chancelier impérial', article: '36', confirmation: true, mandate: 'chancelier' },
  { title: 'Grand Argentier', article: '37', confirmation: true, mandate: null },
  { title: 'Maréchal impérial', article: '20 et 38', confirmation: false, mandate: null },
  { title: 'Grand Héraut', article: '20 et 38', confirmation: false, mandate: null },
  { title: 'Gardien des Passages', article: '20 et 38', confirmation: false, mandate: null },
] as const

export async function ImperialGovernment() {
  const holders = await rows<{ role: string; name: string | null }>(
    pool(),
    `SELECT m.role, CASE WHEN p.published THEN active.name END AS name
     FROM mandates m
     JOIN (${memberSql}) active ON active.account=m.account
     JOIN people p ON p.id=active.person
     WHERE m.scope='' AND m.role='chancelier'`,
  )
  return (
    <Page title="Gouvernement impérial" kicker="Vie impériale">
      <nav className="actions" aria-label="Institutions impériales">
        <a href="/jeu/vie-imperiale">Vie impériale</a>
        <a href="/institutions/couronne">La Couronne</a>
      </nav>
      <Panel title="Registre des grandes charges">
        <p>L’Empereur nomme les ministres. Ceux-ci désignent les Commissaires impériaux auprès des Maisons.</p>
        <div className="pro-grid">
          {offices.map(office => {
            const matches = holders.filter(holder => holder.role === office.mandate)
            const displayed = matches[0]
            return (
              <article className="pro-card" key={office.title}>
                <h3>{office.title}</h3>
                <p>Grande Charte · art. {office.article}</p>
                {office.confirmation && <p>Confirmation requise par les deux Chambres.</p>}
                <p>{!office.mandate ? 'Titulaire à rapprocher du registre des mandats.'
                  : matches.length > 1 ? 'Plusieurs mandats actifs à vérifier.'
                  : displayed ? displayed.name || 'Titulaire enregistré, fiche non publiée.'
                  : 'Aucun mandat actif enregistré.'}</p>
              </article>
            )
          })}
        </div>
      </Panel>
    </Page>
  )
}
