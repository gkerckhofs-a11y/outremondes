import { LibraryShelf, collectionEntries } from './library-navigation'
import { publicCousins } from '../lib/genealogy'
import { WorldRecord } from './reception'
import { rankLabel } from '../lib/identity'
import { IdentityDetails } from './identity'
import { PublicNobility } from './nobility'
import { AtlasMap } from './atlas-map'
import { notFound } from 'next/navigation'
import { books, catalogue } from '../lib/catalogue'
import { one, pool, rows, type Actor } from '../lib/db'
import { publicFamily, publicPeople, publicWorks } from '../lib/community'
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
          src="/art/cour.webp"
          alt="Trois dignitaires de l’Imperium réunis autour d’un acte de cour."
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
              Rejoignez une Maison, siégez à son Conseil et écrivez avec d’autres joueurs l’histoire
              de votre lignée.
            </p>
            <div className="actions">
              <LinkBtn href={active ? '/jeu' : a ? '/accueil' : '/inscription'}>
                {active
                  ? 'Ouvrir mon terminal'
                  : a
                    ? 'Reprendre mon parcours'
                    : 'Rejoindre l’Imperium'}
              </LinkBtn>
              <LinkBtn href="/decouvrir" quiet>
                Découvrir le monde
              </LinkBtn>
            </div>
          </div>
        </div>
      </section>
      <section className="wrap section">
        <div className="section-head">
          <h2>Les Maisons ducales</h2>
          <a href="/maisons">Consulter l’annuaire ↗</a>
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
        <div className="cols">
          <div>
            <h2>Votre première entrée à la cour</h2>
            <p>
              Vous pouvez arriver seul et demander une place dans une Maison. Si vous venez avec
              cinq compagnons, vous pouvez fonder la vôtre et prêter hommage à un suzerain.
            </p>
            <a href="/regles/regles-i">Lire le guide pour débuter ↗</a>
          </div>
          <div>
            <h2>La Grande Bibliothèque</h2>
            <p>
              Les chroniques, les lignages et les complaintes conservent la mémoire de l’Imperium.
              Ces collections se consultent librement.
            </p>
            <a href="/bibliotheque">Entrer dans la bibliothèque ↗</a>
          </div>
        </div>
      </section>
    </main>
  )
}
export function Discover() {
  return (
    <Page
      title="Découvrir l’Imperium"
      kicker="Le jeu de rôle"
      intro="Entre deux rencontres grandeur nature, vos personnages continuent de faire vivre leurs Maisons en ligne."
    >
      <div className="cols">
        <Panel title="Comment entrer en jeu">
          <ol>
            <li>Créez gratuitement votre compte et confirmez votre adresse.</li>
            <li>Rejoignez une Maison ou réunissez cinq compagnons pour fonder la vôtre.</li>
            <li>Préparez votre personnage. Une fois reconnu, il accède à son terminal.</li>
          </ol>
          <div className="actions">
            <LinkBtn href="/inscription">Rejoindre l’Imperium</LinkBtn>
            <a href="/regles/regles-i">Le guide du débutant</a>
          </div>
        </Panel>
        <img
          className="split-image"
          src="/art/emissaires.webp"
          alt="Deux émissaires de Sereïm dans des tenues de mondes différents."
        />
      </div>
      <Listing
        items={[
          { href: '/maisons', title: 'Les six Maisons ducales' },
          {
            href: '/bibliotheque/monde-7',
            title: 'Les Guildes du Commerce, des Sciences et des Arts',
          },
          { href: '/bibliotheque/monde-4', title: 'Les quatre Ordres de chevalerie' },
          { href: '/atlas', title: 'Les mondes et les Portes du Ciel' },
          { href: '/gazette', title: 'La Gazette impériale' },
        ]}
      />
    </Page>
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
        intro="Consultez leurs armes, leur histoire et leurs possibilités d’accueil."
      >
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
  const family = await publicFamily(db, id)
  return (
    <Page
      title={'Maison ' + h.name}
      kicker={original?.tag || (h.state === 'reconnu' ? 'Maison reconnue' : 'Maison en formation')}
      intro={'« ' + h.motto + ' »'}
    >
      <div className="cols">
        <Panel title="Sous sa bannière">
          <Emblem id={id} name={h.name} image={h.image} />
          {h.image && (
            <a href={'/media/' + h.image} download="blason.webp">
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
              Berceau de {original.home} ↗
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
                  ? rankLabel('LORD', p.identity.formeAdresse) + ' de la Maison'
                  : catalogue.jobs.find((j) => j.id === p.profession)?.name || 'Membre',
            }))}
          />
        ) : (
          <Empty>Aucune fiche publique n’est enregistrée.</Empty>
        )}
        <FamilyList items={family} />
      </Panel>
    </Page>
  )
}
export async function Lineage({ id }: { id: string }) {
  const h = await one(
    pool(),
    "SELECT name FROM houses WHERE listed AND id=$1 AND state IN ('historique','reconnu')",
    [id],
  )
  if (!h) notFound()
  return (
    <Page title={'Lignage de la Maison ' + h.name} kicker="Registre impérial">
      <a href={'/maisons/' + id}>Voir la Maison</a>
      <FamilyList items={await publicFamily(pool(), id)} />
    </Page>
  )
}
export async function Profile({ id }: { id: string }) {
  const db = pool(),
    p = await one(db, publicPeople + ' AND p.id::text=$1', [id])
  if (!p) notFound()
  const cousins = await publicCousins(db, id)
  const related = await rows(db, publicWorks + ' AND $1=ANY(e.refs)', [id])
  return (
    <Page
      title={p.nom}
      kicker={p.historical ? 'Personnage historique' : 'Personnage de l’Imperium'}
      intro={p.présentation}
    >
      <Portrait id={p.portrait} name={p.nom} />
      <p>
        <a href={'/maisons/' + p.house}>{p.maison}</a> ·{' '}
        {p.lord ? rankLabel('LORD', p.identity.formeAdresse) + ' · ' : ''}
        {catalogue.jobs.find((j) => j.id === p.profession)?.name} {p.origine}
      </p>
      <IdentityDetails identity={p.identity} />
      <PublicNobility eligible={p.eligible} kinds={p.public_kinds} />
      {p.source && <p>Source · {p.source}</p>}
      <Panel title="Liens reconnus">
        <FamilyList items={await publicFamily(db, id, true)} />
        {cousins.length > 0 && (
          <>
            <h3>Cousinage attesté</h3>
            <Listing items={cousins.map((p) => ({ href: '/personnages/' + p.id, title: p.nom }))} />
          </>
        )}
      </Panel>
      <a href={'/maisons/' + p.house + '/lignage'}>Voir le lignage de la Maison</a>
      {related.length > 0 && (
        <Listing
          items={related.map((w) => ({ href: '/bibliotheque/articles/' + w.id, title: w.title }))}
        />
      )}
    </Page>
  )
}
export async function Atlas({ id, systemId }: { id?: string; systemId?: string }) {
  const additions = await rows(
    pool(),
    `SELECT f.id,f.system_name,coalesce(nullif(e.name,''),f.name) name FROM world_editions e JOIN fiefs f ON f.id=e.fief WHERE e.status='publié' AND NOT(f.id=ANY($1)) ORDER BY name`,
    [catalogue.planets.map((p) => p.id)],
  )
  const worlds = [
    ...catalogue.planets,
    ...additions.map((p) => ({
      id: p.id,
      name: p.name,
      system: p.system_name,
      tag: 'Fief investi',
    })),
  ]
  if (systemId) {
    const s = catalogue.systems.find((x) => x.id === systemId)
    if (!s) notFound()
    return (
      <Page title={'Système de ' + s.name} kicker="Atlas">
        <Panel title="Planètes">
          <Listing
            items={worlds
              .filter((p) => p.system === s.name)
              .map((p) => ({ title: p.name, detail: p.tag, href: '/atlas/' + p.id }))}
          />
        </Panel>
        <Panel title="Portes du Ciel connues">
          <Listing
            items={catalogue.systems
              .filter((x) => s.links.includes(x.name))
              .map((x) => ({ title: x.name, href: '/atlas/systemes/' + x.id }))}
          />
        </Panel>
      </Page>
    )
  }
  const p = catalogue.planets.find((x) => x.id === id)
  if (id && !p) {
    const custom = await one(
      pool(),
      "SELECT f.name,f.system_name,e.name display FROM fiefs f JOIN world_editions e ON e.fief=f.id AND e.status='publié' WHERE f.id=$1",
      [id],
    )
    if (!custom) notFound()
    return (
      <Page title={custom.display || custom.name} kicker={'Atlas · ' + custom.system_name}>
        <WorldRecord id={id} />
        <a href="/atlas">Retour à l’Atlas</a>
      </Page>
    )
  }
  if (p) {
    const system = catalogue.systems.find((x) => x.name === p.system)!
    return (
      <Page title={p.name} kicker={'Atlas · Système de ' + p.system} intro={p.tag}>
        <WorldRecord id={id!} />
        <Panel>
          <p>{p.description}</p>
          <p>La Porte du Ciel de ce système donne accès à {system.links.join(', ')}.</p>
          <a href="/atlas">Retour à l’Atlas</a>
        </Panel>
      </Page>
    )
  }
  return (
    <Page
      title="L’Atlas d’Outreciel"
      kicker="Les chemins de l’Imperium"
      intro={
        'Neuf systèmes, ' +
        worlds.length +
        ' mondes connus et douze liaisons entre les Portes du Ciel.'
      }
    >
      <AtlasMap />
      <div className="tiles">
        {catalogue.systems.map((s) => (
          <Panel key={s.id} title={s.name}>
            <p>Portes vers {s.links.join(', ')}.</p>
            <Listing
              items={worlds
                .filter((p) => p.system === s.name)
                .map((p) => ({ href: '/atlas/' + p.id, title: p.name, detail: p.tag }))}
            />
          </Panel>
        ))}
      </div>
    </Page>
  )
}
export async function Library({ path, q }: { path: string[]; q: Search }) {
  const db = pool(),
    rules = path[0] === 'regles',
    baseBooks = await books(),
    edits = await rows(
      db,
      "SELECT slug,title,body,version,updated_at FROM canon_editions WHERE state='publié'",
    ),
    list = baseBooks.map((b) => {
      const e = edits.find((e) => e.slug === b.slug)
      return e
        ? {
            ...b,
            title: e.title,
            body: e.body as [string, string][],
            edition: e.version,
            date: new Date(e.updated_at).toLocaleDateString('fr-BE'),
          }
        : { ...b, edition: 0, date: '01/12/2026' }
    })
  if (path[1] === 'articles' && path[2]) {
    const w = await one(db, publicWorks + ' AND w.id::text=$1', [path[2]])
    if (!w) notFound()
    const history = await rows(
      db,
      "SELECT version,published_at,title FROM editions WHERE work=$1 AND state='publié' ORDER BY version DESC",
      [w.id],
    )
    return (
      <Page title={w.title} kicker={w.category}>
        <LibraryShelf
          entries={collectionEntries(w.category === 'Complainte' ? 'complaintes' : 'articles')}
        >
          <article className="panel book">
            <p className="meta">
              {w.auteur} · Édition {w.version} ·{' '}
              {new Date(w.published_at).toLocaleDateString('fr-BE')}
            </p>
            <div className="prose">{w.body}</div>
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
              {history.map((e) => (
                <p key={e.version}>
                  {e.version} · {e.title} · {new Date(e.published_at).toLocaleDateString('fr-BE')}
                </p>
              ))}
            </details>
            <a href={'/bibliotheque/contribuer?ouvrage=' + w.id}>Proposer une modification</a>
          </article>
        </LibraryShelf>
      </Page>
    )
  }
  const filter = path[1] || ''
  const collections = ['mondes', 'lignages', 'articles', 'complaintes']
  if (filter && !collections.includes(filter)) {
    const book = list.find((b) => b.slug === filter && b.category === (rules ? 'guide' : 'monde'))
    if (!book) notFound()
    const index = book.body
      .map(([type, text], i) => ({ type, text, i }))
      .filter((x) => x.type === 'h')
    const chapter = path[2] ? Number(path[2].replace(/^p/, '')) : null
    if (chapter !== null && !index.some((x) => x.i === chapter)) notFound()
    const until =
      chapter === null
        ? book.body.length
        : (index.find((x) => x.i > chapter)?.i ?? book.body.length)
    const bookUrl = '/' + path[0] + '/' + book.slug
    const chapters = index.map((x) => ({
      href: chapter === null ? '#p' + x.i : bookUrl + '/p' + x.i,
      label: x.text,
      current: chapter === x.i,
    }))
    return (
      <Page
        title={book.title}
        kicker={rules ? 'Édition joueurs · V0.5' : 'Grande Bibliothèque impériale'}
      >
        <LibraryShelf
          entries={[
            { href: bookUrl, label: 'Lire le livre entier', current: chapter === null },
            ...chapters,
          ]}
        >
          <article className="panel book">
            <a href={rules ? '/regles' : '/bibliotheque/mondes'}>← Retour à la collection</a>
            <p className="meta">
              {book.edition ? 'Révision ' + book.edition : 'Édition de référence'} · {book.date}
            </p>
            {book.body.map(([type, t], i) =>
              chapter !== null && (i < chapter || i >= until) ? null : type === 'h' ? (
                <h2 id={'p' + i} key={i}>
                  {book.slug === 'regles-ii' && t.startsWith('1 bis.') ? (
                    <span id="noblesse">{t}</span>
                  ) : (
                    t
                  )}
                </h2>
              ) : (
                <p id={'p' + i} key={i}>
                  {t}
                </p>
              ),
            )}
          </article>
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
        intro="Pour votre première partie, commencez par le Livre I. Consultez ensuite les ouvrages qui concernent votre rôle."
      >
        <LibraryShelf entries={collectionEntries('regles')}>
          <LinkBtn href="/regles/regles-i">Lire le guide pour débuter</LinkBtn>
          <Listing items={guides.map((b) => ({ href: '/regles/' + b.slug, title: b.title }))} />
        </LibraryShelf>
      </Page>
    )
  const term = (q.q || '').trim().slice(0, 120),
    match = (s: string) => s.toLocaleLowerCase('fr').includes(term.toLocaleLowerCase('fr'))
  const world = list.filter(
    (b) => b.category === 'monde' && (match(b.title) || (term && b.body.some(([, s]) => match(s)))),
  )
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
      ` AND (e.title ILIKE $1 OR e.body ILIKE $1 OR p.sheet->>'nom' ILIKE $1 OR EXISTS(SELECT 1 FROM (${publicPeople}) rp WHERE rp.id::text=ANY(e.refs) AND rp.nom ILIKE $1)) ORDER BY e.published_at DESC`,
    ['%' + term + '%'],
  )
  const groups = [
    [
      'mondes',
      'Livres du Monde',
      world.map((b) => ({ href: '/bibliotheque/' + b.slug, title: b.title })),
    ],
    [
      'lignages',
      'Lignages de l’Imperium',
      [
        ...hs.map((h) => ({ href: '/maisons/' + h.id + '/lignage', title: 'Maison ' + h.name })),
        ...people.map((p) => ({
          href: '/personnages/' + p.id,
          title: p.nom,
          detail: p.lord ? rankLabel('LORD', p.identity.formeAdresse) : undefined,
        })),
      ],
    ],
    [
      'articles',
      'Articles du Monde',
      works
        .filter((w) => w.category.startsWith('Article'))
        .map((w) => ({ href: '/bibliotheque/articles/' + w.id, title: w.title })),
    ],
    [
      'complaintes',
      'Complaintes',
      works
        .filter((w) => w.category === 'Complainte')
        .map((w) => ({ href: '/bibliotheque/articles/' + w.id, title: w.title })),
    ],
  ] as const
  return (
    <Page title="La Grande Bibliothèque impériale" kicker="Archives de Solance">
      <LibraryShelf entries={collectionEntries(filter, term)}>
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
        <form className="search">
          <input
            aria-label="Rechercher dans la bibliothèque"
            name="q"
            defaultValue={term}
            placeholder="Rechercher un livre, un personnage, un récit…"
          />
          <button className="button">Rechercher</button>
        </form>
        <div className={filter ? 'library-collection' : 'library-collections'}>
          {groups
            .filter(([k]) => !filter || k === filter)
            .map(([k, title, items]) => (
              <section className="panel library-section" key={k}>
                {(k === 'mondes' || k === 'lignages') && (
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
                <h2>{title}</h2>
                {items.length ? (
                  <Listing items={[...items]} />
                ) : (
                  <Empty>
                    {term
                      ? 'Aucun résultat pour cette recherche.'
                      : 'Aucune publication pour le moment.'}
                  </Empty>
                )}
              </section>
            ))}
        </div>
      </LibraryShelf>
    </Page>
  )
}
export async function Info({ path }: { path: string }) {
  if (path === 'offres')
    return (
      <Page
        title="Jouer gratuitement"
        kicker="Les offres"
        intro="Le compte, le personnage, la Maison et le mode Conservation sont gratuits."
      >
        <Panel title="Conservation et Expansion">
          <p>
            Le Pass stratégique collectif est envisagé pour les Maisons souhaitant étendre leur
            domaine. Le prix indicatif du cahier de conception est de 9 € par Maison et par mois.
            Les ventes sont fermées pendant le pilote.
          </p>
          <a href="/inscription">Rejoindre l’Imperium</a>
        </Panel>
      </Page>
    )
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
      'Le compte utilise une adresse électronique. La fiche publique présente les informations du personnage. Les brouillons et les rumeurs restent réservés à leur auteur et aux responsables habilités. Une demande de retrait peut être adressée à la régie depuis l’aide.',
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
      <Panel>
        {text[path] && <p>{text[path]}</p>}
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
