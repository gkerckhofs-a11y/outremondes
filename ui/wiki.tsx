import { notFound } from 'next/navigation'
import { books } from '../lib/catalogue'
import { publicWorks } from '../lib/community'
import { pool, rows, type Actor } from '../lib/db'
import { entryUrl } from '../lib/profession-guide'
import { activePassage, wikiPassages } from '../lib/wiki-passages'
import { findWikiSections, wikiRights, wikiSections } from '../lib/wiki'
import { Page } from './shared'
import { collectionEntries, LibraryShelf } from './library-navigation'

export async function Wiki({ slug, a, query = '' }: { slug?: string; a: Actor | null; query?: string }) {
  const section = wikiSections.find(s => s.slug === slug)
  if (slug && !section) notFound()
  const titles = new Map((await books()).map(b => [b.slug, b.title]))
  const db = pool()
  const rights = a ? await wikiRights(db, a.id) : new Set<string>()
  if (section) {
    const passage = wikiPassages.find(p => p.skill === section.id)
    const source = passage && await activePassage(db, passage)
    const articles = await rows(db, publicWorks + ' AND w.category=$1 ORDER BY e.title,w.id', [section.category])
    return <Page title={section.section} kicker="Wiki de la Grande Bibliothèque">
      <nav className="reader-crumb"><a href="/bibliotheque/wiki">Toutes les rubriques du wiki</a>
        <a href={'/bibliotheque/' + section.book}>{titles.get(section.book)}</a></nav>
      <section className="panel"><h2>Contribuer à cette rubrique</h2>
        <p>Exemple de notice · {section.example}</p>
        {section.professions.length ? <>
          <p>Cette rubrique est rédigée par {section.professions.join(' ou ')}. Une autre personne mandatée valide chaque version avant publication.</p>
          <p>Chaque coauteur signe la version qu’il approuve. Les fresques portent la signature d’un illustrateur de la Guilde des Arts.</p>
        </> : <p>Cette rubrique est ouverte à la lecture. Vous pouvez transmettre des sources à un métier habilité ou témoigner auprès de lui.</p>}
        <a href={entryUrl('competences', section.id)}>Fiche de compétence · {section.name}</a>
        {rights.has(section.id) ? <p><a className="button" href={'/bibliotheque/contribuer?rubrique=' + section.slug}>Rédiger une notice</a></p>
          : !a && section.professions.length > 0 && <p><a href={'/connexion?suite=' + encodeURIComponent(section.href)}>Se connecter pour contribuer</a></p>}
      </section>
      {passage && source && <section className="panel"><h2>Passage du livre ouvert aux révisions</h2>
        <a href={'/bibliotheque/' + passage.book + '/p' + (source.index - passage.offset) + '#p' + source.index}>{passage.heading}</a>
      </section>}
      <section className="panel"><h2>Notices publiées</h2>
        {articles.length ? <ul>{articles.map(w => <li key={w.id}><a href={'/bibliotheque/articles/' + w.id}>{w.title}</a> · {[w.auteur, ...w.coauteurs.map((author: { name: string }) => author.name)].join(', ')}</li>)}</ul>
          : <p>Aucune notice publiée dans cette rubrique.</p>}
      </section>
    </Page>
  }
  const term = query.trim().slice(0, 120)
  const visible = findWikiSections(term,titles)
  return <Page title="Wiki de la Grande Bibliothèque" kicker="Archives de Solance"
    intro="Retrouvez les usages de chaque compétence et les notices associées dans les ouvrages de Solance.">
    <LibraryShelf entries={collectionEntries('wiki')}>
      <section className="panel wiki-panel"><h2>Compétences et droits d’écriture</h2>
        <p>Vous pouvez lire les notices publiées, témoigner ou transmettre des sources. Les métiers habilités rédigent dans leur domaine. Chaque modification est sourcée et relue. Les passages ouverts à la révision sont signalés dans les livres.</p>
        <form action="/bibliotheque/wiki" className="actions"><label>Rechercher une compétence, une rubrique ou un livre
          <input type="search" name="q" defaultValue={term} maxLength={120}/></label>
          <button className="button">Rechercher</button>{term && <a href="/bibliotheque/wiki">Tout afficher</a>}</form>
        {term && <p role="status">{visible.length} rubrique{visible.length > 1 ? 's' : ''}.</p>}
        {visible.length > 0 && <div className="wiki-scroll" tabIndex={0} role="region" aria-label="Tableau des compétences">
          <table className="wiki-table"><thead><tr><th scope="col">Compétence</th><th scope="col">En ligne</th><th scope="col">En grandeur nature</th><th scope="col">Rubrique de la bibliothèque</th></tr></thead>
          <tbody>{visible.map(s => <tr key={s.id}><th scope="row"><a href={entryUrl('competences', s.id)}>{s.name}</a>{s.reserved && <small>Aptitude chevaleresque</small>}</th>
            <td data-label="En ligne">{s.online}</td><td data-label="En grandeur nature">{s.gn}</td><td data-label="Rubrique de la bibliothèque"><a href={s.href}>{s.section}</a><small>{titles.get(s.book)}</small>
              {s.professions.length > 0 && <small>Rédaction · {s.professions.join(', ')}</small>}
              {rights.has(s.id) && <small>Votre personnage peut écrire ici.</small>}</td></tr>)}</tbody></table>
        </div>}
      </section>
    </LibraryShelf>
  </Page>
}
