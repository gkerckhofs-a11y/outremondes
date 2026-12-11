import { libraryArt, skillArtwork } from '../lib/editorial-art'
import { JobPortrait } from './job-portrait'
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
    return <Page title={section.section} kicker="Encyclopédie des compétences" cover={skillArtwork(section.id)}>
      <nav className="reader-crumb"><a href="/bibliotheque/wiki">Toutes les compétences</a>
        <a href={'/bibliotheque/' + section.book}>{titles.get(section.book)}</a></nav>
      <section className="panel"><h2>Notices publiées</h2>
        {articles.length ? <ul>{articles.map(w => <li key={w.id}><a href={'/bibliotheque/articles/' + w.id}>{w.title}</a> · {[w.auteur, ...w.coauteurs.map((author: { name: string }) => author.name)].join(', ')}</li>)}</ul>
          : <p>Les archives de Solance ne conservent encore aucune notice sur ce sujet.</p>}
      </section>
      {passage && source && <section className="panel"><h2>Passage ouvert à la révision</h2>
        <a href={'/bibliotheque/' + passage.book + '/p' + (source.index - passage.offset) + '#p' + source.index}>{passage.heading}</a>
      </section>}
      <section className="panel">
        <h2>{section.professions.length ? 'Contribuer à cette rubrique' : 'Sources et témoignages'}</h2>
        <p><strong>Exemple de notice</strong> · {section.example}</p>
        {section.professions.length ? <>
          <p>Métier habilité à rédiger ces notices · {section.professions.join(' ou ')}</p>
          <p>Chaque auteur signe le texte qu’il approuve. Les illustrateurs de la Guilde des Arts signent leurs fresques.
            Une personne mandatée, indépendante des auteurs et des illustrateurs, relit et valide l’ensemble avant publication.</p>
        </> : <p>Cette rubrique est réservée à la lecture. Vous pouvez confier vos sources ou votre témoignage à une personne habilitée à les recueillir.</p>}
        <a href={entryUrl('competences', section.id)}>Fiche de compétence · {section.name}</a>
        {rights.has(section.id) ? <p><a className="button" href={'/bibliotheque/contribuer?rubrique=' + section.slug}>Rédiger une notice</a></p>
          : !a && section.professions.length > 0 && <p><a href={'/connexion?suite=' + encodeURIComponent(section.href)}>Se connecter pour contribuer</a></p>}
      </section>
    </Page>
  }
  const term = query.trim().slice(0, 120)
  const visible = findWikiSections(term,titles)
  return <Page title="Encyclopédie des compétences" kicker="Archives de Solance" cover={term?undefined:libraryArt.encyclopedie}
    intro="Comment recevoir une délégation, lire un blason ou préparer un convoi ? Explorez les archives de Solance au gré de vos recherches.">
    <LibraryShelf catalogue entries={collectionEntries('wiki')}>
      <section className="panel wiki-panel"><h2>Les savoir-faire de l’Imperium</h2>
        <p>Chaque compétence renvoie à un livre et à ses notices. Vous pouvez apporter un témoignage ou confier des sources aux auteurs habilités. Toute révision doit citer ses sources et faire l’objet d’une relecture.</p>
        <form action="/bibliotheque/wiki" className="actions"><label>Rechercher une compétence, une rubrique ou un livre
          <input type="search" name="q" defaultValue={term} maxLength={120}/></label>
          <button className="button">Rechercher</button>{term && <a href="/bibliotheque/wiki">Tout afficher</a>}</form>
        {term && <p role="status">{visible.length
          ? `${visible.length} rubrique${visible.length > 1 ? 's' : ''} pour « ${term} ».`
          : `Aucune rubrique pour « ${term} ». Essayez le nom d’un livre ou d’une compétence.`}</p>}
        {visible.length > 0 && <div className="wiki-scroll" tabIndex={0} role="region" aria-label="Tableau des compétences">
          <table className="wiki-table"><thead><tr><th scope="col">Compétence</th><th scope="col">Depuis le Nexus</th><th scope="col">Lors des rencontres</th><th scope="col">Dans les archives</th></tr></thead>
          <tbody>{visible.map(s => <tr key={s.id}><th scope="row"><div className="wiki-competence"><JobPortrait id={s.id} small/><a href={entryUrl('competences', s.id)}>{s.name}</a></div>{s.reserved && <small>Aptitude chevaleresque</small>}</th>
            <td data-label="Depuis le Nexus">{s.online}</td><td data-label="Lors des rencontres">{s.gn}</td><td data-label="Dans les archives"><a href={s.href}>{s.section}</a><small>{titles.get(s.book)}</small>
              {s.professions.length > 0 && <small>Rédaction · {s.professions.join(', ')}</small>}
              {rights.has(s.id) && <small>Vous pouvez rédiger des notices ici.</small>}</td></tr>)}</tbody></table>
        </div>}
      </section>
    </LibraryShelf>
  </Page>
}
