import {dynastyAge} from '../lib/dynasty-tree'
import { publicWorlds } from '../lib/atlas'
import { searchForm as foldSearch } from '../lib/lecture'
import { NewsLinks, ChantNotes, RelatedChants } from './imperial-news'
import { gallery, houseRoom, rooms } from '../lib/court'
import { ImperialArmorial, ImperialArms } from './imperial-armorial'
import { armsRegister } from '../lib/figures'
import { LineageDirectory, relativesUrl } from './lineage-explorer'
import { lifeStatus } from '../lib/dynasty-tree'
import {
  BookNavigation,
  LibraryShelf,
  collectionEntries,
  type ShelfEntry,
} from './library-navigation'
import {
  chapterHeading,
  endOfSection,
  headingLabel,
  currentRules,
  publicRuleEdition,
} from '../lib/rulebook'
import { Glossary } from './glossary'
import { findBookPassages } from '../lib/library-search'
import { BookBody } from './book-body'
import { relatedReadings } from '../lib/related-readings'
import { IllustratedWorldBooks } from './book-illustrations'
import { ProfessionGuide } from './profession-guide'
import { jobNotes } from '../lib/profession-guide'
import { RuleRegister } from './rule-register'
import practicalNotes from '../data/consignes-rencontres.json'
import { publicCousins } from '../lib/genealogy'
import { rankLabel } from '../lib/identity'
import { IdentityDetails } from './identity'
import { PublicNobility } from './nobility'
import { notFound } from 'next/navigation'
import { books, catalogue } from '../lib/catalogue'
import { one, pool, rows, type Actor } from '../lib/db'
import { editionImageList } from '../lib/edition-images'
import { IllustratedText } from './edition-gallery'
import { locatePassage, wikiPassages } from '../lib/wiki-passages'
import { findWikiSections, wikiByCategory, wikiRights, wikiSections } from '../lib/wiki'
import { wikiPublishedCoauthors } from '../lib/wiki-editorial'
import { publicFamily, publicPeople, publicWorks } from '../lib/community'
import { publicPossessionExhibits } from '../lib/possession-qr'
import {
  Form,
  Area,
  Btn,
  Emblem,
  Empty,
  FamilyList,
  LinkBtn,
  Listing,
  Page,
  Panel,
  Portrait,
  type Search,
} from './shared'

export async function Home({ a }: { a: Actor | null }) {
  const active =
    a && (await one(pool(), "SELECT 1 FROM people WHERE account=$1 AND state='actif'", [a.id]))
  return (
    <main id="contenu">
      <section className="hero">
        <img
          className="hero-art"
          src={gallery}
          alt="Dans une galerie aux hautes fenêtres, les invités de la cour observent un vaisseau au-dessus d’une planète bleue."
          fetchPriority="high"
        />
        <div className="wrap hero-inner">
          <div className="hero-copy">
            <p className="eyebrow">Le jeu de rôle de l’Imperium d’Outreciel</p>
            <h1>
              Les Complaintes
              <br />
              d’Outreciel
            </h1>
            <p>
              Derrière les vitres de la galerie, un vaisseau franchit la Porte du Ciel.
              À vos côtés, une ambassadrice replie une lettre et la glisse dans votre main.
              « Quand on vous demandera qui vous envoie, quel blason montrerez-vous ? »
            </p>
          </div>
        </div>
      </section>
      <section className="wrap section home-entry">
        <h2>Un jeu de rôle entre deux mondes</h2>
        <p>Dans Les Complaintes d’Outreciel, vous incarnez un personnage au sein d’une Maison noble.
          En grandeur nature, vous retrouvez les autres joueurs à la cour. Entre deux rencontres,
          l’histoire continue en ligne. Au Conseil de votre Maison, vous pouvez défendre une alliance,
          administrer votre fief ou décider à qui prêter serment.</p>
        <h2>Votre place dans l’Imperium</h2>
        {active ? <LinkBtn href="/jeu">Ouvrir mon terminal</LinkBtn> : <>
          <p>{a ? 'Choisissez votre prochaine étape.' : 'Créez un compte gratuit et confirmez votre adresse e-mail. Votre choix vous attendra à votre première connexion.'}</p>
          <div className="actions">
            <LinkBtn href={a ? '/fondation' : '/inscription?suite=%2Ffondation'}>Fonder ma Maison</LinkBtn>
            <LinkBtn quiet href={a ? '/maisons' : '/inscription?suite=%2Fmaisons'}>Rejoindre une Maison</LinkBtn>
          </div>
          <p>{a ? <a href="/accueil">Reprendre mon parcours</a> : <a href="/connexion">J’ai déjà un compte</a>}</p>
        </>}
      </section>
      <NewsLinks/>
      <section className="wrap section">
        <div className="section-head">
          <h2>Les Maisons ducales</h2>
          <a href="/maisons">Consulter l’annuaire <span aria-hidden="true" className="link-arrow" /></a>
        </div>
        <div className="house-row">
          {catalogue.houses.map((h) => (
            <a className="house-cell" key={h.id} href={'/maisons/' + h.id}>
              <Emblem id={h.id} name={h.name} />
              <b>{h.name}</b>
              <small>{h.home}</small>
            </a>
          ))}
        </div>
        <div className="cols portal-guides">
          <div>
            <h2>Votre première entrée à la cour</h2>
            <p>
              Vous pouvez arriver seul et demander une place dans une Maison. Si vous venez avec
              cinq compagnons, choisissez votre bannière ducale et votre monde fondateur avant de
              composer vos armes.
            </p>
            <a href="/regles/regles-i">Lire le guide pour débuter <span aria-hidden="true" className="link-arrow" /></a>
            <p>
              <a href="/atlas">Explorer l’Atlas impérial <span aria-hidden="true" className="link-arrow" /></a>
            </p>
            <p>
              <a href="/decouvrir/campagne-de-ronce">Suivre la campagne fictive de Ronce</a>
            </p>
          </div>
          <div>
            <h2>La Grande Bibliothèque</h2>
            <p>
              Les chroniques, les lignages et les complaintes conservent la mémoire de l’Imperium.
              Ces collections se consultent librement.
            </p>
            <a href="/bibliotheque">Entrer dans la bibliothèque <span aria-hidden="true" className="link-arrow" /></a>
          </div>
        </div>
      </section>
    </main>
  )
}
export async function Houses({ id, a, q = {} }: { id?: string; a: Actor | null; q?: Search }) {
  const db = pool()
  if (!id) {
    const hs = await rows(
      db,
      "SELECT id,name,description,motto,image,open,state,overlord,preferences FROM houses WHERE listed AND state IN ('historique','reconnu','projet','correction','soumis') ORDER BY state,name",
    )
    const selected = hs.filter(
      (h) =>
        (!q.duc || h.overlord === q.duc || h.id === q.duc) &&
        (!q.ouvert || h.open) &&
        (!q.langue ||
          String(h.preferences.langue || '')
            .toLowerCase()
            .includes(q.langue.toLowerCase())) &&
        (!q.metier ||
          String(h.preferences.métiers || '')
            .toLowerCase()
            .includes(q.metier.toLowerCase())) &&
        (!q.style ||
          String(h.preferences.orientation || '')
            .toLowerCase()
            .includes(q.style.toLowerCase())) &&
        (!q.debutants || h.preferences.débutants) &&
        (!q.gn || h.preferences.rencontres),
    )
    return (
      <Page
        title="Les Maisons de l’Imperium"
        kicker="Armorial"
        room={rooms.salle}
        intro="Consultez leurs armes, leur histoire et leurs possibilités d’accueil."
      >
        <p>
          <a href={armsRegister + '#maisons-ducales'}>
            Voir l’armorial illustré des six Maisons ducales
          </a>
        </p>
        <details className="record">
          <summary>Filtrer les Maisons</summary>
          <form className="form">
            <label>
              Maison ducale
              <select name="duc" defaultValue={q.duc || ''}>
                <option value="">Toutes</option>
                {catalogue.houses.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Langue
              <input name="langue" defaultValue={q.langue} />
            </label>
            <label>
              Métier recherché
              <input name="metier" list="catalogue-metiers" defaultValue={q.metier} />
              <datalist id="catalogue-metiers">
                {catalogue.jobs.map((j) => (
                  <option key={j.id} value={j.name} />
                ))}
              </datalist>
            </label>
            <label>
              Style de jeu
              <input name="style" defaultValue={q.style} />
            </label>
            {[
              ['ouvert', 'Recrutement ouvert'],
              ['debutants', 'Accueil débutant'],
              ['gn', 'Rencontres facultatives'],
            ].map(([k, l]) => (
              <label className="check" key={k}>
                <input name={k} type="checkbox" defaultChecked={!!q[k]} />
                {l}
              </label>
            ))}
            <Btn>Filtrer</Btn>
          </form>
        </details>
        {!selected.length && <Empty>Aucune Maison ne correspond à ces critères.</Empty>}
        <div className="tiles">
          {selected.map((h) => (
            <a className="tile" key={h.id} href={'/maisons/' + h.id}>
              <Emblem id={h.id} name={h.name} image={h.image} />
              <h2>{h.name}</h2>
              <p>« {h.motto} »</p>
              <small>
                {['projet', 'correction', 'soumis'].includes(h.state) ? 'En formation · ' : ''}
                {h.open ? 'Candidatures ouvertes' : 'Accueil fermé'}
              </small>
            </a>
          ))}
        </div>
      </Page>
    )
  }
  const h = await one(
    db,
    "SELECT id,name,description,motto,image,arms,colors,open,state FROM houses WHERE listed AND id=$1 AND state IN ('historique','reconnu','projet','correction','soumis')",
    [id],
  )
  if (!h) notFound()
  const original = catalogue.houses.find((x) => x.id === id)
  const people = await rows(db, publicPeople + ' AND p.house=$1 ORDER BY nom', [id])
  return (
    <Page
      title={'Maison ' + h.name}
      room={await houseRoom(db, h.id)}
      kicker={original?.tag || (h.state === 'reconnu' ? 'Maison reconnue' : 'Maison en formation')}
      intro={'« ' + h.motto + ' »'}
    >
      {original && (
        <figure style={{ margin: '0 0 1.5rem' }}>
          <a href={'/art/portraits-ducaux/' + original.id + '.webp'} aria-label={'Agrandir le portrait de la Maison ' + h.name}>
            <img src={'/art/portraits-ducaux/' + original.id + '.webp'} alt={'La famille ducale ' + h.name + ' en grand costume'} width={768} height={341} style={{ display: 'block', width: '100%', height: 'auto' }} />
          </a>
          <figcaption>Grand costume de la Maison {h.name} · {h.colors}</figcaption>
        </figure>
      )}
      <div className="cols">
        <Panel title="Sous sa bannière">
          {original && (
            <details className="livery">
              <summary>Signe de livrée et version monochrome</summary>
              <div>
                {['', '-monochrome'].map((ext) => (
                  <a key={ext} href={'/art/livrees/' + original.id + ext + '.svg'} download>
                    <img
                      width={64}
                      height={69}
                      alt={'Livrée de ' + original.name + (ext ? ' en monochrome' : ' en couleurs')}
                      src={'/art/livrees/' + original.id + ext + '.svg'}
                    />
                    {ext ? 'Monochrome' : 'Couleurs'}
                  </a>
                ))}
              </div>
            </details>
          )}
          {(original || h.image) && (
            <a
              href={original ? '/art/' + id + '.png' : '/media/' + h.image}
              download={original ? 'blason-' + id + '.png' : 'blason.webp'}
            >
              Télécharger le blason
            </a>
          )}
          <p>{h.description}</p>
          {original?.about && <p>{original.about}</p>}
          <p>
            {h.arms} · {h.colors}
          </p>
          {original && (
            <a
              href={
                '/atlas/systemes/' +
                original.home.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
              }
            >
              Berceau de {original.home} <span aria-hidden="true" className="link-arrow" />
            </a>
          )}
        </Panel>
        <Panel title="Rejoindre cette Maison">
          {h.open ? (
            a ? (
              <Form action="candidater" back={'/maisons/' + id} values={{ maison: id }}>
                <Area name="message" label="Votre message au recruteur (facultatif)" />
                <Btn>Déposer ma candidature</Btn>
              </Form>
            ) : (
              <LinkBtn href={'/inscription?suite=' + encodeURIComponent('/maisons/' + id)}>
                Créer mon compte pour candidater
              </LinkBtn>
            )
          ) : (
            <Empty>Les candidatures sont fermées pour le moment.</Empty>
          )}
        </Panel>
      </div>
      <RelatedChants reference={h.id}/>
      <Panel title="Lignage et membres">
        <a href={'/maisons/' + id + '/lignage'}>Explorer l’arbre de la Maison</a>
        {people.length ? (
          <Listing
            items={people.map((p) => ({
              href: '/personnages/' + p.id,
              title: p.nom,
              detail: p.historical
                ? 'Personnage historique'
                : p.lord
                  ? rankLabel(p.house_state === 'historique' ? 'DUC' : 'LORD', p.identity.formeAdresse) + ' de la Maison'
                  : catalogue.jobs.find((j) => j.id === p.profession)?.name || 'Membre',
            }))}
          />
        ) : (
          <Empty>Aucune fiche publique n’est enregistrée.</Empty>
        )}
        <p>Consultez l’arbre dynastique pour situer les générations, unions et descendances publiquement attestées.</p>
      </Panel>
    </Page>
  )
}
export { Lineage } from './lineage-explorer'
export async function Profile({ id }: { id: string }) {
  const db = pool(),
    p = await one(db, publicPeople + ' AND p.id::text=$1', [id])
  if (!p) notFound()
  const cousins = await publicCousins(db, id)
  const related = await rows(db, publicWorks + ' AND $1=ANY(e.refs)', [id])
  const exhibits = p.historical ? [] : await publicPossessionExhibits(db, id)
  const status = lifeStatus({ life: p.vie || '', death: p.décès || '' })
  return (
    <Page
      title={p.nom}
      kicker={p.dyn_ref ? 'Dynasties de l’an 612' : p.historical ? 'Personnage historique' : 'Personnage de l’Imperium'}
      intro={p.présentation}
    >
      <Portrait id={p.portrait} name={p.nom} />
      {p.dyn_role && <p>{p.dyn_role}</p>}{p.dyn_bio && p.dyn_bio!==p.présentation && <p>{p.dyn_bio}</p>}{p.dyn_source && <small>{p.dyn_source}</small>}
      <dl className="dynasty-dates" aria-label="Chronologie du personnage">
        <div><dt>{p.décès?'Âge au décès':'Âge en 612'}</dt><dd>{dynastyAge(p.naissance,p.décès,p.vie)??'Inconnu'}{dynastyAge(p.naissance,p.décès,p.vie)!=null?' ans':''}</dd></div>
        <div><dt>Naissance (année RP)</dt><dd>{p.naissance || 'Non documentée'}</dd></div>
        <div><dt>Décès (année RP)</dt><dd>{p.décès || 'Non documenté'}</dd></div>
      </dl>
      <p className={'dynasty-life dynasty-life-' + status.kind}>{status.label}</p>
      <p>
        <a href={'/maisons/' + p.house}>{p.maison}</a> ·{' '}
        {p.lord ? rankLabel(p.house_state === 'historique' ? 'DUC' : 'LORD', p.identity.formeAdresse) + ' · ' : ''}
        {catalogue.jobs.find((j) => j.id === p.profession)?.name} {p.origine}
      </p>
      <IdentityDetails identity={p.identity} />
      <PublicNobility eligible={p.eligible} kinds={p.public_kinds} />
      {p.source && <p>Source · {p.source}</p>}
      {exhibits.length > 0 && <Panel title="Possessions exposées">
        <div className="pro-directory">{exhibits.map(item => (
          <article className="pro-card" key={item.token}>
            {item.image && <img className="possession-picture" src={item.image} alt={'Illustration · ' + item.name} loading="lazy" />}
            <h3><a href={'/possessions/q/' + encodeURIComponent(item.token)}>{item.name}</a></h3>
            {item.rarity && <p>{item.rarity}</p>}
            {item.description && <p className="prose">{item.description}</p>}
          </article>
        ))}</div>
      </Panel>}
      <RelatedChants reference={id}/>
      <Panel title="Liens reconnus">
        <FamilyList items={await publicFamily(db, id, true)} />
        {cousins.length > 0 && (
          <>
            <h3>Cousinage attesté</h3>
            <Listing items={cousins.map((p) => ({ href: '/personnages/' + p.id, title: p.nom }))} />
          </>
        )}
      </Panel>
      <a href={relativesUrl(p.house, p.id)}>
        Situer {p.nom} dans le lignage de la Maison {p.maison}
      </a>
      {related.length > 0 && (
        <Listing
          items={related.map((w) => ({ href: '/bibliotheque/articles/' + w.id, title: w.title }))}
        />
      )}
    </Page>
  )
}
export { Atlas } from './world-atlas'
function publicationAuthors(author: string | null, coauthors: { name: string }[] = []) {
  return [...(author ? [author] : []), ...coauthors.map(({ name }) => name)]
}
export async function Library({ path, q, a, global = false }: { global?: boolean; path: string[]; q: Search; a: Actor | null }) {
  if (path[0] === 'bibliotheque' && path[1] === 'lignages')
    return <LineageDirectory search={q.q || ''} />
  if (path[0] === 'bibliotheque' && path[1] === 'armorial') {
    if (path.length > 3 || (path[2] && path[2] !== 'atelier')) notFound()
    return <ImperialArmorial books={await books()} atelier={path[2] === 'atelier'} />
  }
  const term = (q.q || '').trim().slice(0, 120)
  const db = pool(),
    rules = path[0] === 'regles',
    baseBooks = await books(),
    edits = await rows(
      db,
      "SELECT slug,title,body,version,updated_at FROM canon_editions WHERE state='publié'",
    ),
    list = baseBooks.map((b) => {
      const e = edits.find((e) => e.slug === b.slug)
      const edition = e && (b.category === 'guide' ? publicRuleEdition(b, e.title, e.body) : e)
      return edition
        ? {
            ...b,
            title: edition.title,
            body: edition.body as [string, string][],
            edition: e.version,
            date: new Date(e.updated_at).toLocaleDateString('fr-BE'),
          }
        : { ...b, edition: 0, date: '01/12/2026' }
    })
  if (rules && (path[1] === 'metiers' || path[1] === 'competences')) {
    return (
      <ProfessionGuide
        readings={relatedReadings(list, currentRules(baseBooks, list))}
        group={path[1]}
        slug={path[2]}
        books={list}
        book={list.find((b) => b.slug === 'regles-iii')!}
      />
    )
  }
  if (rules && (path[1] === 'numeros' || path[1] === 'lexique')) {
    if (path.length > 3) notFound()
    const register = currentRules(baseBooks, list)
    if (path[1] === 'lexique')
      return <Glossary books={list} rules={register} id={path[2]} q={q.q} back={q.retour} />
    return (
      <RuleRegister
        books={list}
        rules={register}
        readings={relatedReadings(list, register)}
        id={path[2]}
        jump={q.numero}
        searchTerm={term}
      />
    )
  }
  if (path[1] === 'articles' && path[2]) {
    const w = await one(db, publicWorks + ' AND w.id::text=$1', [path[2]])
    if (!w) notFound()
    const section = wikiByCategory.get(w.category)
    const writable = !section || (a && (await wikiRights(db, a.id)).has(section.id))
    const history = await rows(
      db,
      `SELECT e.version,e.published_at,e.title,e.body,e.sources,e.wiki_author_name,${editionImageList},${wikiPublishedCoauthors} FROM editions e WHERE e.work=$1 AND e.state='publié' ORDER BY e.version DESC`,
      [w.id],
    )
    const authors = publicationAuthors(w.auteur, w.coauteurs)
    return (
      <Page title={w.title} kicker={w.category}>
        <LibraryShelf
          entries={collectionEntries(w.category === 'Complainte' ? 'complaintes' : 'articles')}
        >
          <article className="panel book">
            <p className="meta">
              {authors.join(', ')} · Édition {w.version} ·{' '}
              {new Date(w.published_at).toLocaleDateString('fr-BE')}
            </p>
            {section && <nav className="reader-crumb"><a href={section.href}>{section.section}</a><a href="/bibliotheque/wiki">Wiki de la bibliothèque</a></nav>}
            {w.category === 'Complainte' && <ChantNotes id={w.id}/>}
            <IllustratedText work={w.id} version={w.version} text={w.body} images={w.illustrations}/>
            <p>Sources et nature du récit · {w.sources}</p>
            {w.refs.length > 0 && (
              <Listing
                items={await Promise.all(
                  w.refs.map(async (ref: string) => {
                    const p = await one(db, publicPeople + ' AND p.id::text=$1', [ref])
                    if (p) return { href: '/personnages/' + ref, title: p.nom }
                    const h = await one(
                      db,
                      "SELECT name FROM houses WHERE listed AND id=$1 AND state IN ('historique','reconnu','projet','correction','soumis')",
                      [ref],
                    )
                    return h
                      ? { href: '/maisons/' + ref, title: h.name }
                      : {
                          href: '/atlas/' + ref,
                          title: catalogue.planets.find((x) => x.id === ref)?.name || '',
                        }
                  }),
                ).then((items) => items.filter((item) => item.title))}
              />
            )}
            <details>
              <summary>Historique des éditions</summary>
              {wikiPassages.filter(p => p.id === w.id).map(p =>
                <details key={p.id}><summary>Texte de référence · {p.heading}</summary><p>{p.original}</p></details>)}
              {history.map((e) => {
                if ((section || e.illustrations.length > 0) && e.version !== w.version) {
                  const signedBy = publicationAuthors(e.wiki_author_name, e.coauteurs)
                  return (
                    <details key={e.version}>
                      <summary>Édition {e.version} · {e.title}</summary>
                      {signedBy.length > 0 && <p className="meta">Signé par {signedBy.join(', ')}</p>}
                      <IllustratedText work={w.id} version={e.version} text={e.body} images={e.illustrations}/>
                      <p>Sources · {e.sources}</p>
                    </details>
                  )
                }
                return (
                  <p key={e.version}>
                    {e.version} · {e.title} · {new Date(e.published_at).toLocaleDateString('fr-BE')}
                  </p>
                )
              })}
            </details>
            {writable ? (
              <a href={'/bibliotheque/contribuer?ouvrage=' + w.id}>Proposer une modification</a>
            ) : section && (
              <p>
                {section.professions.length > 0 && <>Rédaction · {section.professions.join(', ')}. </>}
                <a href={section.href}>Consulter les droits de la rubrique</a>
              </p>
            )}
          </article>
        </LibraryShelf>
      </Page>
    )
  }
  const filter = path[1] || ''
  const collections = ['mondes', 'lignages', 'articles', 'complaintes']
  // Reconstruct return links from a known collection, never from an arbitrary URL.
  const fromWorldShelf = filter === 'mondes' || q.rayon === 'mondes'
  const params = new URLSearchParams({ q: term })
  if (global || q.origine==='recherche') params.set('origine','recherche')
  if (fromWorldShelf) params.set('rayon', 'mondes')
  const context = term ? '?' + params.toString() : ''
  const searchHome = q.origine==='recherche' ? '/jeu/recherche' : '/bibliotheque' + (fromWorldShelf ? '/mondes' : '')
  if (filter && !collections.includes(filter)) {
    const book = list.find((b) => b.slug === filter && b.category === (rules ? 'guide' : 'monde'))
    if (!book) notFound()
    const index = book.body
      .map(([type, text], i) => ({ type, text, i }))
      .filter((x) => x.type === 'h')
    const chapter = path[2] ? Number(path[2].replace(/^p/, '')) : null
    if (chapter !== null && !index.some((x) => x.i === chapter)) notFound()
    const until = chapter === null ? book.body.length : endOfSection(book, chapter)
    const bookUrl = '/' + path[0] + '/' + book.slug
    const readingPath = bookUrl + (chapter === null ? '' : '/p' + chapter)
    const chapterTitle =
      rules && chapter !== null && chapterHeading(book.body[chapter][1])
        ? headingLabel(book.body[chapter][1])
        : undefined
    const reference = baseBooks.find((b) => b.slug === book.slug)!
    const passages = wikiPassages.map(p => ({ p, index: locatePassage(book,p) }))
      .filter(({index}) => index >= (chapter ?? 0) && index < until)
    const published = passages.length ? await rows(db, publicWorks + ' AND w.id=ANY($1::uuid[])', [passages.map(({p}) => p.id)]) : []
    const rights = a && passages.length ? await wikiRights(db, a.id) : new Set<string>()
    const wiki = Object.fromEntries(passages.map(({p,index}) => {
      const edition = published.find(w => w.id === p.id)
      return [index, { href: p.section.href, label: p.section.section,
        work: p.id, images: edition?.illustrations, body: edition?.body, version: edition?.version,
        authors: edition && publicationAuthors(edition.auteur, edition.coauteurs),
        article: edition && '/bibliotheque/articles/' + p.id,
        edit: rights.has(p.skill) ? '/bibliotheque/contribuer?passage=' + p.id : undefined }]
    }))
    const reviewed =
      book.edition === 0 || JSON.stringify(reference.body) === JSON.stringify(book.body)
    const chapters: ShelfEntry[] = []
    let group: ShelfEntry | undefined
    const jobHeadings = new Set(Object.values(jobNotes).map((v) => v[0]))
    for (const x of index) {
      if (book.slug === 'regles-iii' && jobHeadings.has(x.text)) continue
      const entry: ShelfEntry = {
        href: chapter === null ? '#p' + x.i : bookUrl + '/p' + x.i + context,
        label: rules ? headingLabel(x.text) : x.text,
        current: chapter === x.i,
      }
      if (rules && chapterHeading(x.text)) {
        group = { ...entry, children: [] }
        chapters.push(group)
      } else if (group) group.children!.push(entry)
      else chapters.push(entry)
    }
    const sections = rules && chapter !== null && chapterHeading(book.body[chapter][1])
      ? index.filter((x) => chapterHeading(x.text))
      : index
    const previous = sections.findLast((x) => chapter !== null && x.i < chapter)
    const next = sections.find((x) => x.i >= until)
    return (
      <Page
        title={chapterTitle || book.title}
        kicker={
          chapterTitle
            ? book.title
            : rules
              ? 'Édition joueurs · V0.5'
              : 'Grande Bibliothèque impériale'
        }
      >
        <LibraryShelf
          reading
          bookNavigation={
            <BookNavigation
              books={list}
              current={book}
              readingPath={rules ? readingPath : undefined}
            />
          }
          entries={[
            { href: bookUrl + context, label: 'Lire le livre entier', current: chapter === null },
            ...chapters,
          ]}
        >
          <article className="panel book">
            <nav className="reader-actions" aria-label="Retour au catalogue">
              {term && <a href={searchHome + '?q=' + encodeURIComponent(term)}>← Résultats pour « {term} »</a>}
              <a href={rules ? '/regles' : '/bibliotheque/mondes'}>{rules ? 'Guides des règles' : 'Livres du Monde'}</a>
              <a href="/bibliotheque">Grande Bibliothèque</a>
            </nav>
            {['monde-1', 'monde-6'].includes(book.slug) &&
              (chapter === null ||
                book.body[chapter][1].startsWith('Prologue') ||
                book.body[chapter][1] === 'Article 1 — L’Imperium') && <ImperialArms />}
            {book.slug === 'regles-iii' && (
              <nav className="rule-entry" aria-label="Métiers et compétences">
                <LinkBtn href="/regles/metiers">Choisir un métier</LinkBtn>
                <a href="/regles/competences">Consulter une compétence</a>
              </nav>
            )}
            {(!rules || book.edition > 0) && (
              <p className="meta">
                {book.edition ? 'Révision ' + book.edition : 'Édition de référence'} · {book.date}
              </p>
            )}
            <BookBody
              wiki={wiki}
              readings={relatedReadings(list, currentRules(baseBooks, list))}
              book={book}
              reviewed={reviewed}
              chapter={chapter}
              until={until}
              url={bookUrl}
            />
            {chapter === null && wikiSections.some(s => s.book === book.slug) && <section>
              <h2>Rubriques contributives de cet ouvrage</h2>
              <ul>{wikiSections.filter(s => s.book === book.slug).map(s =>
                <li key={s.id}><a href={s.href}>{s.section}</a> · {s.name}</li>)}</ul>
            </section>}
          </article>
          {chapter !== null && (
            <nav className="rule-pager" aria-label="Poursuivre la lecture">
              {previous && <a rel="prev" href={bookUrl + '/p' + previous.i + context}>← {headingLabel(previous.text)}</a>}
              {next && <a rel="next" href={bookUrl + '/p' + next.i + context}>{headingLabel(next.text)} →</a>}
            </nav>
          )}
        </LibraryShelf>
      </Page>
    )
  }
  const guides = list.filter((b) => b.category === 'guide')
  if (rules)
    return (
      <Page
        title="Les règles du jeu"
        kicker="Édition joueurs · V0.5"
        intro="Vous arrivez dans un empire gouverné par de grandes Maisons. Pour prendre part à son histoire, commencez par une personne à rencontrer, un métier à exercer et une première promesse à tenir."
      >
        <LibraryShelf entries={collectionEntries('regles')}>
          <div className="rule-entry">
            <LinkBtn href="/regles/regles-i/p4">Faire mes premiers pas</LinkBtn>
            <a href="/regles/lexique">Lexique de l’Imperium</a>
            <a href="/regles/numeros/1">Lire les règles dans l’ordre</a>
            <a href="/regles/numeros">Sommaire des 114 règles</a>
          </div>
          <p>
            <a href="/regles/metiers">Choisir un métier et découvrir ses compétences</a>
          </p>
          <h2>Les sept guides thématiques</h2>
          <a href="/regles/regles-i">Lire le guide pour débuter</a>
          <Listing items={guides.map((b) => ({ href: '/regles/' + b.slug, title: b.title }))} />
        </LibraryShelf>
      </Page>
    )
  if (global && !term) return <Page title="Recherche globale"><form className="search" role="search" action="/jeu/recherche">
    <input type="search" name="q" maxLength={120} required aria-label="Rechercher dans Outreciel" placeholder="Personnage, Maison, planète, règle…"/><button className="button">Rechercher</button></form></Page>
  const world = list.filter((b) => b.category === 'monde')
  const worldItems = term
    ? findBookPassages(world, term, context)
    : world.map((b) => ({ href: '/bibliotheque/' + b.slug, title: b.title }))
  const guideItems = !filter && term ? findBookPassages(guides, term, context) : []
  const numberQuery = !filter && /^(?:r[eè]gle\s*|n[°º]\s*)?(\d+)$/iu.exec(term)
  const exactRule = numberQuery &&
    currentRules(baseBooks, list).find((rule) => rule.number === Number(numberQuery[1]))
  const people = await rows(
    db,
    publicPeople + " AND (p.sheet->>'nom' ILIKE $1 OR h.name ILIKE $1) ORDER BY nom LIMIT 150",
    ['%' + term + '%'],
  )
  const hs = await rows(
    db,
    "SELECT id,name FROM houses WHERE listed AND state IN ('historique','reconnu') AND name ILIKE $1 ORDER BY name",
    ['%' + term + '%'],
  )
  const works = await rows(
    db,
    publicWorks +
      ` AND (e.title ILIKE $1 OR e.body ILIKE $1 OR w.category ILIKE $1 OR p.sheet->>'nom' ILIKE $1 OR EXISTS(SELECT 1 FROM (${publicPeople}) rp WHERE rp.id::text=ANY(e.refs) AND rp.nom ILIKE $1)) ORDER BY e.published_at DESC`,
    ['%' + term + '%'],
  )
  const groups = [
    [
      'numero',
      'Règle par numéro',
      exactRule ? [{
        href: '/regles/numeros/' + exactRule.number + context,
        title: 'Règle ' + exactRule.number + ' · ' + exactRule.title,
      }] : [],
    ],
    ['planetes','Planètes de l’Atlas', global && term ? (await publicWorlds(db)).filter(w=>foldSearch([w.name,w.system,w.biome].join(' ')).includes(foldSearch(term))).map(w=>({href:'/atlas/'+w.id,title:w.name,detail:[w.system,w.biome].filter(Boolean).join(' · ')})) : []],
    ['maisons','Maisons', global && term ? hs.map(h=>({href:'/maisons/'+h.id,title:h.name})) : []],
    ['mondes', 'Livres du Monde', worldItems],
    ['guides', 'Guides des règles', guideItems],
    ['wiki', 'Rubriques du wiki', term ? findWikiSections(term, new Map(list.map(b => [b.slug,b.title])))
      .map(s => ({href: s.href, title: s.section + ' · ' + s.name})) : []],
    [
      'lignages',
      'Lignages de l’Imperium',
      [
        ...hs.map((h) => ({ href: '/maisons/' + h.id + '/lignage', title: 'Maison ' + h.name })),
        ...people.map((p) => ({
          href: '/personnages/' + p.id,
          title: p.nom,
          detail: p.lord ? rankLabel(p.house_state === 'historique' ? 'DUC' : 'LORD', p.identity.formeAdresse) : undefined,
        })),
      ],
    ],
    [
      'articles',
      'Articles du Monde',
      works
        .filter((w) => w.category.startsWith('Article') || wikiByCategory.has(w.category))
        .map((w) => ({ href: '/bibliotheque/articles/' + w.id, title: w.title, detail: global ? w.body.slice(0,145) : undefined })),
    ],
    [
      'complaintes',
      'Complaintes',
      works
        .filter((w) => w.category === 'Complainte')
        .map((w) => ({ href: '/bibliotheque/articles/' + w.id, title: w.title, detail: global ? w.body.slice(0,145) : undefined })),
    ],
  ] as const
  const scoped = groups.filter(([key]) =>
    ['planetes','maisons'].includes(key) ? global : filter ? key === filter : !!term || (key !== 'guides' && key !== 'numero' && key !== 'wiki'),
  )
  const visible = term ? scoped.filter(([, , items]) => items.length > 0) : scoped
  const total = visible.reduce((count, [, , items]) => count + items.length, 0)
  const shelfName = groups.find(([key]) => key === filter)?.[1]
  const catalogueUrl = global ? '/jeu/recherche' : '/bibliotheque' + (filter ? '/' + filter : '')
  return (
    <Page
      title={global ? 'Recherche globale' : shelfName || 'La Grande Bibliothèque impériale'}
      kicker={filter ? 'Grande Bibliothèque impériale' : 'Archives de Solance'}
    >
      <LibraryShelf entries={collectionEntries(filter, term)} title="Collections et outils">
        <form className="search" role="search" action={catalogueUrl}>
          <input
            type="search"
            aria-label={shelfName ? 'Rechercher dans ' + shelfName : 'Rechercher dans la bibliothèque'}
            name="q"
            defaultValue={term}
            maxLength={120}
            placeholder={shelfName ? 'Rechercher dans cette collection…' : 'Livre, règle, personnage, récit…'}
          />
          <button className="button">Rechercher</button>
        </form>
        {term ? (
          <p className="library-search-feedback" role="status">
            {total ? total + (total === 1 ? ' résultat' : ' résultats') : 'Aucun résultat'} pour « {term} ».
            {!total && ' Essayez un autre mot.'}
            <a href={catalogueUrl}>Effacer la recherche</a>
            {filter && <a href={'/bibliotheque?q=' + encodeURIComponent(term)}>Chercher dans toute la bibliothèque</a>}
          </p>
        ) : !filter && (
          <nav className="library-shortcuts" aria-label="Accès directs">
            <a href="/bibliotheque/mondes">Livres du Monde</a>
            <a href="/bibliotheque/wiki">Wiki par compétence</a>
            <a href="/regles">Règles du jeu</a>
            <a href="/bibliotheque/lignages">Lignages</a>
            <a href="/regles/lexique">Lexique</a>
          </nav>
        )}
        {filter === 'mondes' && !term && <ImperialArms />}
        {!filter && !term && (
          <figure className="library-hero">
            <img
              src="/art/bibliotheque/solance.webp"
              alt="Une archiviste consulte un grand livre sous la verrière orbitale des archives."
              width="1280"
              height="853"
              fetchPriority="high"
            />
            <figcaption>La salle de lecture de Solance</figcaption>
          </figure>
        )}
        <div className={filter ? 'library-collection' : 'library-collections'}>
          {visible.map(([k, title, items]) => (
            <section className="panel library-section" key={k}>
              {!term && ((k === 'mondes' && !filter) || k === 'lignages') && (
                <figure>
                  <img
                    src={'/art/bibliotheque/' + (k === 'mondes' ? 'atlas' : 'lignages') + '.webp'}
                    loading="lazy"
                    width="880"
                    height="587"
                    alt={
                      k === 'mondes'
                        ? 'Une cartographe règle une sphère armillaire au-dessus de son atlas.'
                        : 'Les portraits d’un lignage et ses sceaux sur un registre déplié.'
                    }
                  />
                </figure>
              )}
              {!filter && <h2>{title}</h2>}
              {items.length ? (
                <>
                  {k === 'mondes' && filter === 'mondes' && !term ? (
                    <IllustratedWorldBooks books={world} />
                  ) : (
                    <Listing
                      items={global ? items.map(item=>{
                        const target=new URL(item.href,'https://outreciel.invalid')
                        target.searchParams.set('recherche',term)
                        return {...item,href:target.pathname+target.search+target.hash}
                      }) : k === 'lignages' && !term ? items.slice(0, hs.length) : [...items]}
                    />
                  )}
                  {k === 'lignages' && (
                    <a
                      className="collection-more"
                      href={
                        '/bibliotheque/lignages' + (term ? '?q=' + encodeURIComponent(term) : '')
                      }
                    >
                      Explorer le registre des lignages →
                    </a>
                  )}
                </>
              ) : (
                <Empty>Aucune publication pour le moment.</Empty>
              )}
            </section>
          ))}
        </div>
      </LibraryShelf>
    </Page>
  )
}
export async function Info({ path, encounterDesk = false }: { path: string; encounterDesk?: boolean }) {
  const titles: Record<string, string> = {
    gazette: 'La Gazette impériale',
    rencontres: 'Les rencontres',
    conditions: 'Conditions du pilote',
    confidentialite: 'Confidentialité',
    securite: 'Sécurité et retrait',
  }
  const title = titles[path]
  if (!title) notFound()
  const text: Record<string, string> = {
    conditions:
      'Cette campagne de test sert à essayer les parcours avec des identités et des récits fictifs. Les conditions de participation à la campagne publique devront être validées par l’organisation.',
    confidentialite:
      'Le compte utilise une adresse électronique. La fiche publique présente les informations du personnage. Les rumeurs de la fiche personnage suivent leurs cercles de diffusion. Dans le Livre des rumeurs, les feuillets modérés sont lisibles par les personnages actifs sous le pseudonyme du Courtisan. Une demande de retrait peut être adressée à la régie depuis l’aide.',
    securite:
      'Les interactions sont volontaires. Vous pouvez interrompre une scène, vous retirer et contacter la régie. En rencontre, le signal « STOP JEU » suspend le jeu.',
  }
  const cat = path === 'gazette' ? 'Gazette' : path === 'rencontres' ? 'Rencontre' : 'Information'
  const works = await rows(
    pool(),
    publicWorks + ' AND w.category=$1 ORDER BY e.published_at DESC',
    [cat],
  )
  return (
    <Page title={title}>
      {encounterDesk && <nav className="player-local" aria-label="Rencontres en jeu"><a href="/jeu/rencontres">Calendrier et inscriptions</a><a href="/jeu/politique?vue=saison">Mes invitations</a></nav>}
      <Panel>
        {text[path] && <p>{text[path]}</p>}
        {path === 'securite' &&
          Object.entries(practicalNotes).map(([title, notes]) => (
            <details className="record" key={title}>
              <summary>{title}</summary>
              {notes.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </details>
          ))}
        {works.length ? (
          <Listing
            items={works.map((w) => ({ href: '/bibliotheque/articles/' + w.id, title: w.title }))}
          />
        ) : (
          !text[path] && (
            <Empty>
              {path === 'gazette' ? 'Aucun numéro publié.' : 'Aucune rencontre annoncée.'}
            </Empty>
          )
        )}
      </Panel>
    </Page>
  )
}
