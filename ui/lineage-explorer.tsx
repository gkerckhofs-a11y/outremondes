import { notFound } from 'next/navigation'
import { publicFamily, publicPeople } from '../lib/community'
import { pool, rows } from '../lib/db'
import { Emblem, Empty, Page, type R, type Search } from './shared'
import { DynastyTree } from './dynasty-tree'
import type { DynastyMember, DynastyRecord } from '../lib/dynasty-tree'
import { LibraryShelf } from './library-navigation'

type Member = DynastyMember
type House = { id: string; name: string }
const publicHouses =
  "SELECT id,name FROM houses WHERE listed AND state IN ('historique','reconnu') ORDER BY name"
const memberList = 'SELECT id,house,maison,nom,présentation,naissance,décès,vie,portrait,historical,lord,dyn_ref FROM (' + publicPeople + ') members'
const directory = '/bibliotheque/lignages'
const treeUrl = (house: string) => '/maisons/' + encodeURIComponent(house) + '/lignage'
export const relativesUrl = (house: string, person: string) =>
  treeUrl(house) + '?personne=' + encodeURIComponent(person) + '#entourage'
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr')
const houseEntries = (houses: House[], current?: string) =>
  houses.map((h) => ({ href: treeUrl(h.id), label: 'Maison ' + h.name, current: h.id === current }))

function MemberLinks({ members, mine=false }: { members: Member[]; mine?:boolean }) {
  return (
    <ul className="lineage-members">
      {members.map((m) => (
        <li key={m.id}>
          <a href={'/personnages/' + m.id+(mine?'?palais=lignage':'')}>{m.nom}</a>
          <a
            className="relative-link"
            href={relativesUrl(m.house, m.id)}
            aria-label={'Voir l’entourage de ' + m.nom}
          >
            Entourage ↗
          </a>
        </li>
      ))}
    </ul>
  )
}

export async function LineageDirectory({ search }: { search: string }) {
  const term = search.trim().slice(0, 120),
    needle = fold(term)
  const [houses, members] = await Promise.all([
    rows<House>(pool(), publicHouses),
    rows<Member>(pool(), memberList + ' ORDER BY nom'),
  ])
  const matches = houses
    .map((h) => {
      const people = members.filter((p) => p.house === h.id),
        whole = fold('Maison ' + h.name).includes(needle)
      return {
        h,
        people,
        found: whole ? people : people.filter((p) => fold(p.nom).includes(needle)),
        whole,
      }
    })
    .filter((x) => x.whole || x.found.length)
  return (
    <Page
      title="Lignages de l’Imperium"
      kicker="Grande Bibliothèque impériale"
      intro="Ouvrez le lignage d’une Maison ou cherchez une personne par son nom. Son entourage vous permet de suivre les liens reconnus de proche en proche."
    >
      <LibraryShelf
        title="Maisons du registre"
        entries={[{ href: '/bibliotheque', label: 'Grande Bibliothèque' }, ...houseEntries(houses)]}
      >
        <nav className="player-local"><a href="/institutions/couronne">La branche impériale</a><a href="/casting">Rôles ouverts au casting</a></nav>
        <form className="search" action={directory}>
          <input
            type="search"
            aria-label="Maison ou personnage"
            name="q"
            defaultValue={term}
            placeholder="Maison ou personnage"
          />
          <button className="button">Rechercher</button>
          {term && <a href={directory}>Tout afficher</a>}
        </form>
        <div className="lineage-houses">
          {matches.map(({ h, people, found }) => (
            <article className="panel lineage-house" key={h.id}>
              <header>
                <Emblem id={h.id} name={h.name} />
                <div>
                  <h2>
                    <a href={treeUrl(h.id)}>Maison {h.name}</a>
                  </h2>
                  <small>
                    {people.length} {people.length === 1 ? 'fiche publique' : 'fiches publiques'}
                  </small>
                </div>
              </header>
              <a href={treeUrl(h.id)}>Ouvrir le lignage de {h.name} →</a>
              {term && found.length > 0 && <MemberLinks members={found} />}
            </article>
          ))}
        </div>
        {!matches.length && (
          <Empty>Aucune Maison ni aucun personnage public ne correspond à cette recherche.</Empty>
        )}
      </LibraryShelf>
    </Page>
  )
}

// Only public, recorded links join people into a branch. Sharing a House is insufficient.
function groupBranches(members: Member[], links: R[]) {
  const neighbours = new Map<string, Set<string>>(),
    childIds = new Set<string>()
  for (const l of links) {
    for (const [a, b] of [
      [l.a, l.b],
      [l.b, l.a],
    ]) {
      if (!neighbours.has(a)) neighbours.set(a, new Set())
      neighbours.get(a)!.add(b)
    }
    if (l.kind === 'adoption' || l.kind === 'filiation') childIds.add(l.b)
  }
  const seen = new Set<string>(),
    branches: { id: string; title: string; members: Member[]; links: R[] }[] = []
  for (const m of members) {
    if (!neighbours.has(m.id) || seen.has(m.id)) continue
    const people = new Set([m.id]),
      queue = [m.id]
    for (const id of queue)
      for (const n of neighbours.get(id) || [])
        if (!people.has(n)) {
          people.add(n)
          queue.push(n)
        }
    for (const id of people) seen.add(id)
    const relatives = members.filter((p) => people.has(p.id)),
      records = links.filter((l) => people.has(l.a))
    const names = [...new Set(records.map((l) => l.branch as string).filter(Boolean))]
    const roots = relatives.filter((p) => !childIds.has(p.id))
    const anchors = roots.length ? roots : relatives
    branches.push({
      id: 'branche-' + m.id,
      title: names.length
        ? names.join(' · ')
        : anchors
            .slice(0, 2)
            .map((p) => p.nom)
            .join(' et '),
      members: relatives,
      links: records,
    })
  }
  return { branches, isolated: members.filter((p) => !seen.has(p.id)) }
}

function Entourage({ person, links, mine=false }: { person: Member; links: R[]; mine?:boolean }) {
  const groups = new Map<string, { name: string; id: string; house: string; detail: string }[]>()
  for (const l of links) {
    if (l.a !== person.id && l.b !== person.id) continue
    const a = person.id === l.a,
      parent = l.kind === 'filiation' || l.kind === 'adoption'
    const heading = parent
      ? a
        ? 'Enfants'
        : 'Parents'
      : l.kind === 'union'
        ? 'Unions'
        : 'Fraternités jurées'
    const detail = [
      l.kind === 'adoption' ? 'Adoption' : '',
      l.branch ? 'Branche ' + l.branch : '',
      l['house_' + (a ? 'b' : 'a')] !== person.house
        ? 'Maison ' + l['maison_' + (a ? 'b' : 'a')]
        : '',
    ]
      .filter(Boolean)
      .join(' · ')
    groups.set(heading, [
      ...(groups.get(heading) || []),
      { name: a ? l.nom_b : l.nom_a, id: a ? l.b : l.a, house: a ? l.house_b : l.house_a, detail },
    ])
  }
  return (
    <section className="panel kin-panel" id="entourage">
      <h2>Entourage de {person.nom}</h2>
      <a href={'/personnages/' + person.id+(mine?'?palais=lignage':'')}>Lire la fiche de {person.nom}</a>
      {['Parents', 'Enfants', 'Unions', 'Fraternités jurées']
        .filter((x) => groups.has(x))
        .map((group) => (
          <section key={group}>
            <h3>{group}</h3>
            <ul className="lineage-members">
              {groups.get(group)!.map((r) => (
                <li key={r.id + r.detail}>
                  <div>
                    <a href={relativesUrl(r.house, r.id)}>{r.name}</a>
                    {r.detail && <small>{r.detail}</small>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      {!groups.size && <p>Aucun lien familial public n’est enregistré pour cette personne.</p>}
    </section>
  )
}

export async function Lineage({ id, q, mine = false }: { id: string; q: Search; mine?: boolean }) {
  const houses = await rows<House>(pool(), publicHouses),
    house = houses.find((h) => h.id === id)
  if (!house) notFound()
  const [members, links] = await Promise.all([
    rows<Member>(pool(), memberList + ' WHERE house=$1 ORDER BY nom', [id]),
    publicFamily(pool(), id),
  ])
  const selected = q.personne ? members.find((p) => p.id === q.personne) : undefined
  if (q.personne && !selected) notFound()
  const { branches, isolated } = groupBranches(members, links)
  branches.sort((a,b)=>Number(b.members.some(p=>p.dyn_ref))-Number(a.members.some(p=>p.dyn_ref)))
  const term = (q.q || '').trim().slice(0, 120)
  const matches = term && members.filter((p) => fold(p.nom).includes(fold(term)))
  const entries = [
    { href: directory, label: 'Toutes les Maisons' },
    ...branches.map((b) => ({ href: '#' + b.id, label: b.title })),
    ...(isolated.length ? [{ href: '#sans-lien', label: 'Fiches sans lien publié' }] : []),
    ...houseEntries(houses, id),
  ]
  return (
    <Page title={'Lignage de la Maison ' + house.name} kicker="Registre impérial" intro="Parcourez les générations, les unions et les descendances attestées. Les notices et les dates s’ouvrent directement dans l’arbre.">
      <LibraryShelf title="Naviguer dans les lignages" entries={entries}>
        <nav className="reader-crumb">
          {mine && <><a href="/jeu/ma-maison">Retour à ma Maison</a><a href="/jeu/registre">Mes actes de lignage</a></>}
          <a href={directory}>Les lignages</a>
          <a href={'/maisons/' + id}>Voir la Maison {house.name}</a>
        </nav>
        <form className="search" action={mine?'/jeu/ma-maison/lignage':treeUrl(id)}>
          <input
            type="search"
            aria-label="Chercher dans cette Maison"
            name="q"
            defaultValue={term}
            placeholder="Nom d’un personnage"
          />
          <button className="button">Rechercher</button>
        </form>
        {selected && <Entourage person={selected} links={links} mine={mine} />}
        {matches && (
          <section className="panel">
            <h2>Résultats pour « {term} »</h2>
            {matches.length ? (
              <MemberLinks mine={mine} members={matches} />
            ) : (
              <Empty>Aucune fiche publique à ce nom dans la Maison.</Empty>
            )}
          </section>
        )}
        {branches.length > 0 && (
          <>
            <h2>Branches familiales</h2>
            <p>
              Chaque carte ouvre une notice biographique ; les traits représentent uniquement les
              liens publiquement reconnus. Les liens confidentiels n’y figurent pas.
            </p>
          </>
        )}
        {branches.map((b) => (
          <section key={b.id} id={b.id} className="panel lineage-branch">
            <h3>{b.members.some(p=>p.dyn_ref)?'Branche contemporaine · an 612':b.title}</h3>
            <DynastyTree mine={mine} members={b.members} links={b.links as DynastyRecord[]} focus={selected?.id} />
            <details>
              <summary>Voir les fiches de cette branche en liste</summary>
              <MemberLinks mine={mine} members={b.members} />
            </details>
          </section>
        ))}
        {!!isolated.length && (
          <section id="sans-lien" className="panel lineage-branch">
            <h2>Fiches sans lien publié</h2>
            <MemberLinks mine={mine} members={isolated} />
          </section>
        )}
        {!members.length && (
          <Empty>Aucune fiche publique n’est enregistrée pour cette Maison.</Empty>
        )}
      </LibraryShelf>
    </Page>
  )
}
