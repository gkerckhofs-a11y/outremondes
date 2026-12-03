import { notFound } from 'next/navigation'
import { books } from '../lib/catalogue'
import { publicWorks } from '../lib/community'
import { pool, rows, type Actor } from '../lib/db'
import { entryUrl } from '../lib/profession-guide'
import { wikiRights, wikiSections } from '../lib/wiki'
import { Page } from './shared'
import { collectionEntries, LibraryShelf } from './library-navigation'

export async function Wiki({ slug, a, query = '' }: { slug?: string; a: Actor | null; query?: string }) {
  const section = wikiSections.find(s => s.slug === slug)
  if (slug && !section) notFound()
  const titles = new Map((await books()).map(b => [b.slug, b.title]))
  const db = pool()
  const rights = a ? await wikiRights(db, a.id) : new Set<string>()
  if (section) {
    const articles = await rows(db, publicWorks + ' AND w.category=$1 ORDER BY e.title,w.id', [section.category])
    return <Page title={section.section} kicker="Wiki de la Grande Bibliothèque">
      <nav className="reader-crumb"><a href="/bibliotheque/wiki">Toutes les rubriques du wiki</a>
        <a href={'/bibliotheque/' + section.book}>{titles.get(section.book)}</a></nav>
      <section className="panel"><h2>Contribuer à cette rubrique</h2>
        <p>Exemple de notice · {section.example}</p>
        <p>La rédaction demande {section.reserved ? 'une dignité chevaleresque reconnue' : 'la compétence ' + section.name}.
          {' '}Une autre personne mandatée pour la relecture ({section.scope}) valide chaque version avant publication.</p>
        <a href={entryUrl('competences', section.id)}>Fiche de compétence · {section.name}</a>
        {rights.has(section.id) ? <p><a className="button" href={'/bibliotheque/contribuer?rubrique=' + section.slug}>Rédiger une notice</a></p>
          : !a && <p><a href={'/connexion?suite=' + encodeURIComponent(section.href)}>Se connecter pour contribuer</a></p>}
      </section>
      <section className="panel"><h2>Notices publiées</h2>
        {articles.length ? <ul>{articles.map(w => <li key={w.id}><a href={'/bibliotheque/articles/' + w.id}>{w.title}</a> · {w.auteur}</li>)}</ul>
          : <p>Aucune notice publiée dans cette rubrique.</p>}
      </section>
    </Page>
  }
  const term = query.trim().slice(0, 120)
  const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')
  const visible = wikiSections.filter(s => fold([s.name, s.section, titles.get(s.book), s.online, s.gn].join(' ')).includes(fold(term)))
  return <Page title="Wiki de la Grande Bibliothèque" kicker="Archives de Solance"
    intro="Choisissez une compétence pour découvrir ce qu’elle permet de jouer et les notices que votre personnage peut enrichir.">
    <LibraryShelf entries={collectionEntries('wiki')}>
      <section className="panel wiki-panel"><h2>Compétences et droits d’écriture</h2>
        <p>Les notices publiées sont ouvertes à la lecture. Chaque modification est sourcée et relue. Les livres de référence, les actes officiels et les documents privés gardent leur propre circuit.</p>
        <form action="/bibliotheque/wiki" className="actions"><label>Rechercher une compétence, une rubrique ou un livre
          <input type="search" name="q" defaultValue={term} maxLength={120}/></label>
          <button className="button">Rechercher</button>{term && <a href="/bibliotheque/wiki">Tout afficher</a>}</form>
        {term && <p role="status">{visible.length} rubrique{visible.length > 1 ? 's' : ''}.</p>}
        {visible.length > 0 && <div className="wiki-scroll" tabIndex={0} role="region" aria-label="Tableau des compétences">
          <table className="wiki-table"><thead><tr><th scope="col">Compétence</th><th scope="col">En ligne</th><th scope="col">En grandeur nature</th><th scope="col">Rubrique modifiable</th></tr></thead>
          <tbody>{visible.map(s => <tr key={s.id}><th scope="row"><a href={entryUrl('competences', s.id)}>{s.name}</a>{s.reserved && <small>Aptitude chevaleresque</small>}</th>
            <td data-label="En ligne">{s.online}</td><td data-label="En grandeur nature">{s.gn}</td><td data-label="Rubrique modifiable"><a href={s.href}>{s.section}</a><small>{titles.get(s.book)}</small>
              {rights.has(s.id) && <small>Votre personnage peut écrire ici.</small>}</td></tr>)}</tbody></table>
        </div>}
      </section>
    </LibraryShelf>
  </Page>
}
