import { catalogue } from '../lib/catalogue'
import narrative from '../data/actualite-612.json'
import { randomUUID } from 'node:crypto'
import { notFound } from 'next/navigation'
import { publicChants, complainteQuery } from '../lib/complaintes'
import { one, pool, rows, allowed, type Actor } from '../lib/db'
import { origin } from '../lib/auth'
import { qrDrawing } from '../lib/encounter-qr'
import { Page, Panel, Form, Input, Area, Btn, type Search } from './shared'

const shelf = '/bibliotheque/complaintes'
const href = (id: string) => '/bibliotheque/articles/' + id
const archiveHref = (id: string) => href(id) + '?collection=complaintes'
export async function ImperialNews() {
  const news = await rows(
    pool(),
    'SELECT id,title,body,publish_at FROM imperial_dispatches WHERE NOT withdrawn AND publish_at<=now() ORDER BY publish_at DESC,id',
  )
  return (
    <Page title="Le crépuscule de la Concorde" kicker="L’Imperium aujourd’hui">
      {news.map((n) => (
        <article className="panel" key={n.id} id={'annonce-'+n.id}>
          <h2>{n.title}</h2>
          <p>{new Date(n.publish_at).toLocaleDateString('fr-BE', { timeZone: 'Europe/Brussels' })}</p>
          <p className="prose">{n.body}</p>
        </article>
      ))}
      <article className="panel book">
        {narrative.map((text, i) =>
          text.startsWith('#### ') ? (
            <h2 key={i}>{text.slice(5)}</h2>
          ) : (
            <p key={i}>{text.startsWith('**') ? <strong>{text.slice(2, -2)}</strong>
              : text.startsWith('*') ? <em>{text.slice(1, -1)}</em>
              : text}</p>
          ),
        )}
      </article>
      <nav className="subnav">
        <a href={shelf}>Lire les Complaintes</a>
        <a href="/gazette">Gazette impériale</a>
        <a href="/atlas">Atlas</a>
        <a href="/maisons">Maisons</a>
        <a href="/bibliotheque/monde-6">Grande Charte des Sceaux</a>
      </nav>
    </Page>
  )
}
export async function NewsLinks() {
  const song = await one(pool(), complainteQuery + ' ORDER BY p.published_at DESC,p.id LIMIT 1')
  return (
    <section className="wrap section">
      <h2>L’Imperium aujourd’hui</h2>
      <p>An 612 · À Solance, les audiences du Pacificateur se font rares.</p>
      <a href="/actualite">Lire Le crépuscule de la Concorde</a>
      {song && (
        <p>
          Complainte à l’honneur · <a href={archiveHref(song.id)}>{song.title}</a>
        </p>
      )}
    </section>
  )
}
const normalized = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr').trim()
export async function ChantShelf({ q }: { q: Search }) {
  const db = pool()
  const works = await rows(
    db,
    `SELECT p.id,p.title,p.auteur,p.sources,p.published_at,p.composed,p.evoked,p.origin,p.themes,p.collections,
    left(p.body,150) excerpt, safe.labels FROM (${complainteQuery}) p LEFT JOIN LATERAL
    (SELECT array_agg(label) labels FROM (SELECT h.name label FROM houses h WHERE h.id=ANY(p.refs) AND h.listed AND h.state IN ('historique','reconnu')
      UNION SELECT f.name FROM fiefs f WHERE f.id=ANY(p.refs) AND f.id=ANY($2::text[])) names) safe ON true
    WHERE $1='' OR position($1 in translate(lower(concat_ws(' ',p.title,p.body,p.auteur,p.sources,p.origin,array_to_string(p.themes,' '),array_to_string(p.collections,' '),array_to_string(safe.labels,' '))),
      'àâäéèêëîïôöùûüç','aaaeeeeiioouuuc'))>0 ORDER BY p.published_at DESC,p.id`,
    [normalized((q.q || '').slice(0, 120)), catalogue.planets.map((p) => p.id)],
  )
  const fields = [
    ['categorie', 'Catégorie', 'themes'],
    ['recueil', 'Recueil', 'collections'],
    ['composition', 'Année de composition', 'composed'],
    ['epoque', 'Époque évoquée', 'evoked'],
    ['auteur', 'Attribution', 'auteur'],
    ['origine', 'Origine', 'origin'],
    ['reference', 'Maison ou monde', 'labels'],
  ] as const
  const values = (v: unknown): string[] =>
    Array.isArray(v) ? v.map(String) : v == null ? ['Inconnue'] : [String(v)]
  const visible = works.filter((w) =>
    fields.every(([key, , prop]) => !q[key] || q[key].split('|').every((v) => values(w[prop]).includes(v))),
  )
  if (q.tri === 'titre') visible.sort((a, b) => a.title.localeCompare(b.title, 'fr'))
  if (q.tri === 'historique')
    visible.sort(
      (a, b) => (a.composed ?? Infinity) - (b.composed ?? Infinity) || a.title.localeCompare(b.title, 'fr'),
    )
  const pages = Math.max(1, Math.ceil(visible.length / 24)),
    page = Math.min(pages, Math.max(1, Math.floor(Number(q.page) || 1)))
  const pageLink = (n: number) => shelf + '?' + new URLSearchParams({ ...q, page: String(n) })
  return (
    <Page title="Livre des Complaintes" kicker="Grande Bibliothèque impériale">
      <form className="panel form" action={shelf}>
        <label>
          Rechercher dans les Complaintes
          <input type="search" name="q" defaultValue={q.q} maxLength={120} />
        </label>
        <details open={fields.some(([key]) => !!q[key]) || undefined}>
          <summary>Classement et filtres</summary>
          {fields.map(([key, label, prop]) => (
            <label key={key}>
              {label}
              <select
                name={key}
                multiple={key === 'categorie'}
                defaultValue={key === 'categorie' ? (q[key] || '').split('|') : q[key] || ''}
              >
                <option value="">Tous</option>
                {[...new Set(works.flatMap((w) => values(w[prop])))]
                  .sort((a, b) => a.localeCompare(b, 'fr'))
                  .map((v) => (
                    <option key={v}>{v}</option>
                  ))}
              </select>
            </label>
          ))}
          <label>
            Trier par
            <select name="tri" defaultValue={q.tri || 'recent'}>
              <option value="recent">Publication récente</option>
              <option value="historique">Année de composition</option>
              <option value="titre">Titre</option>
            </select>
          </label>
        </details>
        <button className="button">Rechercher</button>
        <a href={shelf}>Réinitialiser</a>
      </form>
      <Panel title="Œuvres publiées">
        {!visible.length && <p>Aucune complainte ne correspond à ces critères.</p>}
        {visible.slice((page - 1) * 24, page * 24).map((w) => (
          <article key={w.id}>
            <h3>
              <a href={archiveHref(w.id)}>{w.title}</a>
            </h3>
            <p>
              {[w.composed != null ? 'An ' + w.composed : 'Date inconnue', ...w.themes, w.origin]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p>{w.excerpt}</p>
          </article>
        ))}
        {pages > 1 && (
          <nav>
            {page > 1 && <a href={pageLink(page - 1)}>Précédent</a>} · {page}/{pages} ·{' '}
            {page < pages && <a href={pageLink(page + 1)}>Suivant</a>}
          </nav>
        )}
      </Panel>
      <p className="actions"><a href="/bibliotheque/contribuer?collection=complaintes">Proposer une œuvre</a><a href="/actualite">L’Imperium aujourd’hui</a></p>
    </Page>
  )
}
export async function ChantNotes({ id }: { id: string }) {
  const m = await one(pool(), 'SELECT * FROM complainte_catalogue WHERE work=$1', [id])
  const qr = qrDrawing(origin() + href(id))
  return (
    <aside>
      <a href={shelf}>Livre des Complaintes</a>
      <p>
        Composition · {m?.composed != null ? 'an ' + m.composed : 'date inconnue'} · Époque évoquée ·{' '}
        {m?.evoked != null ? 'an ' + m.evoked : 'inconnue'}
      </p>
      {m && (
        <p>
          {m.origin} · {m.themes.join(', ')} ·{' '}
          {m.collections.map((c: string) => (
            <a key={c} href={shelf + '?recueil=' + encodeURIComponent(c)}>
              {c}{' '}
            </a>
          ))}
        </p>
      )}
      <details>
        <summary>Code QR de cette œuvre</summary>
        <svg
          role="img"
          aria-label="Lien permanent vers cette complainte"
          width="160"
          height="160"
          viewBox={'0 0 ' + qr.size + ' ' + qr.size}
        >
          <rect width={qr.size} height={qr.size} fill="white" />
          <path d={qr.path} fill="black" />
        </svg>
      </details>
    </aside>
  )
}

export async function RelatedChants({ reference }: { reference: string }) {
  const found = await rows(pool(), complainteQuery + ' WHERE $1=ANY(p.refs) ORDER BY p.title', [reference])
  return found.length ? (
    <nav aria-label="Complaintes associées">
      <h3>Complaintes associées</h3>
      {found.map((w) => (
        <p key={w.id}>
          <a href={archiveHref(w.id)}>{w.title}</a>
        </p>
      ))}
    </nav>
  ) : null
}
export async function EditorialOffice({ a }: { a: Actor }) {
  const db = pool(),
    arts = await allowed(db, a, 'éditer', 'arts'),
    canon = await allowed(db, a, 'canon')
  if (!arts && !canon) notFound()
  const back = '/regie/actualite'
  return (
    <Page title="Actualité et Complaintes" kicker="Régie éditoriale">
      {canon && (
        <Panel title="Programmer une nouvelle publique">
          <Form action="édition-612" back={back} values={{ operation: 'programmer', id: randomUUID() }}>
            <Input name="titre" label="Titre public" max={150} required />
            <Area name="texte" label="Texte de la nouvelle publique" required />
            <Input name="publication" label="Date réelle avec fuseau (ex. 2026-12-10T18:00+01:00)" required />
            <Btn>Programmer la publication</Btn>
          </Form>
          {(
            await rows(
              db,
              'SELECT id,title,publish_at FROM imperial_dispatches WHERE NOT withdrawn ORDER BY publish_at DESC',
            )
          ).map((n) => (
            <Form key={n.id} action="édition-612" back={back} values={{ operation: 'retirer', id: n.id }}>
              <p>
                {n.title} · {new Date(n.publish_at).toLocaleString('fr-BE', { timeZone: 'Europe/Brussels' })}
              </p>
              <Btn>Retirer cette nouvelle</Btn>
            </Form>
          ))}
        </Panel>
      )}
      {arts && (
        <Panel title="Classer les œuvres publiées">
          {(await publicChants(db)).map((w) => (
            <details key={w.id}>
              <summary>{w.title}</summary>
              <Form action="édition-612" back={back} values={{ operation: 'classer', oeuvre: w.id }}>
                <Input name="composition" label="Année de composition (calendrier de la Concorde)" value={w.composed?.toString()} />
                <Input name="epoque" label="Année évoquée" value={w.evoked?.toString()} />
                <Input name="origine" label="Origine publique" value={w.origin || ''} />
                <Input
                  name="genres"
                  label="Catégories, séparées par une virgule"
                  value={w.themes.join(', ')}
                />
                <Input
                  name="recueils"
                  label="Recueils, séparés par une virgule"
                  value={w.collections.join(', ')}
                />
                <Btn>Enregistrer le classement</Btn>
              </Form>
            </details>
          ))}
        </Panel>
      )}
    </Page>
  )
}
