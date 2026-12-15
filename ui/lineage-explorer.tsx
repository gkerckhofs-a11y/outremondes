import { libraryArt } from '../lib/editorial-art'
import { notFound } from 'next/navigation'
import { SectionTabs } from './section-tabs'
import { publicDynastyCourt, publicFamily, publicLineageTrail, publicPeople } from '../lib/community'
import { pool, rows } from '../lib/db'
import { Emblem, Empty, Page, type R, type Search } from './shared'
import { DynastyTree } from './dynasty-tree'
import { dynastyGraph, familyUnits, unionYear, type DynastyMember, type DynastyRecord } from '../lib/dynasty-tree'
import { LibraryShelf } from './library-navigation'

type Member = DynastyMember & {aliases?:string[]}
type House = { id: string; name: string }
const publicHouses =
  "SELECT id,name FROM houses WHERE listed AND state IN ('historique','reconnu') ORDER BY name"
const memberList = 'SELECT id,house,maison,nom,présentation,naissance,décès,vie,portrait,historical,lord,dyn_ref,aliases FROM (' + publicPeople + ') members'
const directory = '/bibliotheque/lignages'
const treeUrl = (house: string) => '/maisons/' + encodeURIComponent(house) + '/lignage'
export const relativesUrl = (house: string, person: string, palace=false) =>
  (palace?'/jeu/ma-maison/lignage':treeUrl(house)) + '?personne=' + encodeURIComponent(person) + '#entourage'
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr')
const nameMatches=(person:Member,needle:string)=>[person.nom,...(person.aliases||[])].some(name=>fold(name).includes(needle))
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
            href={relativesUrl(m.house, m.id, mine)}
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
        found: whole ? people : people.filter(p=>nameMatches(p,needle)),
        whole,
      }
    })
    .filter((x) => x.whole || x.found.length)
  return (
    <Page
      title="Lignages de l’Imperium"
      cover={term?undefined:libraryArt.archives}
      kicker="Grande Bibliothèque impériale"
      intro="Choisissez une Maison ou cherchez un nom pour remonter le fil des générations, d’une branche à l’autre."
    >
      <LibraryShelf
        title="Maisons du registre"
        entries={[{ href: '/bibliotheque', label: 'Grande Bibliothèque' }, ...houseEntries(houses)]}
      >
        <nav className="player-local"><a href="/institutions/couronne">La branche impériale</a><a href="/casting">Rôles ouverts dans les dynasties</a></nav>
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
          <Empty>Aucun nom du registre public ne correspond à cette recherche.</Empty>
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

type Relative = { name: string; id: string; house: string; detail: string }
function Entourage({ person, links, mine=false }: { person: Member; links: R[]; mine?:boolean }) {
  const groups = new Map<string, Relative[]>()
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
        : l.kind === 'concubinage' ? 'Concubinages' : 'Fraternités jurées'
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
  const parentage=links.filter(link=>link.kind==='filiation'||link.kind==='adoption')
  const parents=new Set(parentage.filter(link=>link.b===person.id).map(link=>link.a))
  const siblings=new Map<string,Relative>()
  for(const link of parentage){
    if(link.b===person.id||!parents.has(link.a))continue
    const theirs=new Set(parentage.filter(tie=>tie.b===link.b).map(tie=>tie.a))
    const half=parents.size===2 && theirs.size===2 && [...theirs].filter(p=>parents.has(p)).length===1
    siblings.set(link.b,{id:link.b,name:link.nom_b,house:link.house_b,detail:half?'Demi-fratrie attestée':''})
  }
  if(siblings.size)groups.set('Fratrie connue',[...siblings.values()])
  return (
    <section className="panel kin-panel" id="entourage">
      <h2>Entourage de {person.nom}</h2>
      <a href={'/personnages/' + person.id+(mine?'?palais=lignage':'')}>Lire la fiche de {person.nom}</a>
      {['Parents', 'Fratrie connue', 'Unions', 'Concubinages', 'Enfants', 'Fraternités jurées']
        .filter((x) => groups.has(x))
        .map((group) => (
          <section key={group}>
            <h3>{group}</h3>
            <ul className="lineage-members">
              {groups.get(group)!.map((r) => (
                <li key={r.id + r.detail}>
                  <div>
                    <a href={relativesUrl(r.house, r.id, mine&&r.house===person.house)}>{r.name}</a>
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

export async function Lineage({ id, q, mine = false, inPalace = false }: { id: string; q: Search; mine?: boolean; inPalace?: boolean }) {
  const houses = await rows<House>(pool(), publicHouses),
    house = houses.find((h) => h.id === id)
  if (!house) notFound()
  const [members, links, court] = await Promise.all([
    rows<Member>(pool(), memberList + ' WHERE house=$1 ORDER BY nom', [id]),
    publicFamily(pool(), id),
    publicDynastyCourt(pool(), id),
  ])
  const selected = q.personne ? members.find((p) => p.id === q.personne) : undefined
  if (q.personne && !selected) notFound()
  const partnerships = links.filter(link=>link.kind==='concubinage')
  const { branches, isolated } = groupBranches(members, links.filter(link=>link.kind!=='concubinage'))
  branches.sort((a,b)=>Number(b.members.some(p=>p.dyn_ref))-Number(a.members.some(p=>p.dyn_ref)))
  const view=q.vue==='alliances'?'alliances':q.vue==='archives'?'archives':'contemporaine'
  const currentBranches=branches.filter(branch=>branch.members.some(p=>p.dyn_ref))
  const visibleBranches=view==='alliances'?[]:view==='archives'?
    branches.filter(branch=>!currentBranches.includes(branch)):
    (currentBranches.length ? currentBranches : branches)
  const relatives=selected ? await publicFamily(pool(),selected.id,true,true) : []
  const axis=q.axe==='descendance'?'descendance':q.axe==='ascendance'?'ascendance':null
  const trail=selected && axis ? await publicLineageTrail(pool(),selected.id,axis) : []
  const graph=dynastyGraph(members,links as DynastyRecord[])
  const people=new Map(graph.people.map(person=>[person.id,person]))
  const alliances=familyUnits(graph).unions.filter(({tie})=>people.get(tie.a)?.house!==people.get(tie.b)?.house)
    .filter(({tie})=>q.epoque==='612'?tie.branch==="Dynasties de l’an 612":
      q.epoque==='archives'?tie.branch!=="Dynasties de l’an 612":true)
  const term = (q.q || '').trim().slice(0, 120)
  const matches = term && members.filter(p=>nameMatches(p,fold(term)))
  const entries = [
    ...(inPalace?[]:[{ href: directory, label: 'Toutes les Maisons' }]),
    ...visibleBranches.map((b) => ({ href: '#' + b.id, label: b.title })),
    ...(isolated.length ? [{ href: '#sans-lien', label: 'Personnes sans branche connue' }] : []),
    ...(inPalace?[]:houseEntries(houses, id)),
  ]
  return (
    <Page title={'Lignage de la Maison ' + house.name} kicker="Registre impérial" intro="Unions, filiations et mémoire dynastique.">
      <LibraryShelf title="Naviguer dans les lignages" entries={entries}>
        <nav className="reader-crumb">
          {mine && <><a href="/jeu/ma-maison?onglet=archives&salon=lignage">Retour au lignage de ma Maison</a><a href="/jeu/registre">Mes actes de lignage</a><a href="/jeu/lignages">Atelier des lignages</a></>}
          <a href={directory}>Les lignages</a>
          <a href={'/maisons/' + id}>Voir la Maison {house.name}</a>
        </nav>
        <p className="lineage-instruction">Sélectionnez un portrait pour consulter sa notice et les dates connues.</p>
        <SectionTabs level={3} label="Vues du lignage" current={view} items={([['contemporaine','Famille contemporaine'],['archives','Archives historiques'],['alliances','Alliances matrimoniales']] as const).map(([mode,label])=>({id:mode,label,href:(inPalace?'/jeu/ma-maison/lignage':treeUrl(id))+'?vue='+mode}))}/>
        <form className="search" action={inPalace?'/jeu/ma-maison/lignage':treeUrl(id)}><input type="hidden" name="vue" value={view}/>
          <input
            type="search"
            aria-label="Chercher dans cette Maison"
            name="q"
            defaultValue={term}
            placeholder="Nom d’un personnage"
          />
          <button className="button">Rechercher</button>
        </form>
        {selected && <>
          <Entourage person={selected} links={relatives} mine={mine} />
          <section className="panel" id="generations">
            <h2>Remonter les branches de {selected.nom}</h2>
            <nav className="player-local" aria-label="Explorer les générations">
              {([['ascendance','Ascendance'],['descendance','Descendance']] as const).map(([key,label])=>
                <a key={key} href={(inPalace?'/jeu/ma-maison/lignage':treeUrl(id))+'?personne='+encodeURIComponent(selected.id)+'&axe='+key+'#generations'}
                  aria-current={axis===key?'page':undefined}>{label}</a>)}
            </nav>
            {axis && (trail.length ? [1,2,3,4].map(depth=>{
              const level=trail.filter(person=>person.depth===depth)
              return level.length>0 && <section key={depth}>
                <h3>{depth===1?'Génération directe':depth+' générations'}</h3>
                <ul>{level.map(person=><li key={person.id}><a href={relativesUrl(person.house,person.id,inPalace&&person.house===id)}>
                  {person.nom}</a> · {person.maison}</li>)}</ul>
              </section>
            }) : <Empty>Aucun lien reconnu dans cette direction.</Empty>)}
          </section>
        </>}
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
        {view==='alliances' && <section className="panel">
          <h2>Mariages entre Maisons</h2>
          <form className="search" action={inPalace?'/jeu/ma-maison/lignage':treeUrl(id)}>
            <input type="hidden" name="vue" value="alliances"/>
            <label>Époque <select name="epoque" defaultValue={q.epoque || ''}>
              <option value="">Toutes</option><option value="612">Dynasties de 612</option><option value="archives">Autres unions reconnues</option>
            </select></label><button className="button">Afficher</button>
          </form>
          {alliances.length===0 ? <Empty>Aucune union publiée pour cette sélection.</Empty> :
            <ul>{alliances.map(({tie,children})=>{
              const a=people.get(tie.a)!,b=people.get(tie.b)!,date=unionYear(tie)
              return <li key={tie.a+':'+tie.b}>
                <a href={relativesUrl(a.house,a.id,inPalace&&a.house===id)}>{a.name}</a> · <a href={relativesUrl(b.house,b.id,inPalace&&b.house===id)}>{b.name}</a>
                <p>{date ? 'Mariage en '+date : 'Date non renseignée'} · {tie.transmittedName || 'Transmission non documentée'}</p>
                {children.length>0 && <p>Enfants communs · {children.map(child=>people.get(child.child)?.name).join(', ')}</p>}
                {tie.source && <small>Source · {tie.source}</small>}
              </li>
            })}</ul>}
        </section>}
        {(court.length>0 || partnerships.length>0) && <section className="panel">
          <h2>Autres liens reconnus</h2>
          <ul>{partnerships.map(link=><li key={link.a+':'+link.b+':concubinage'}>
            <a href={relativesUrl(link.house_a,link.a,inPalace&&link.house_a===id)}>{link.nom_a}</a> · <a href={relativesUrl(link.house_b,link.b,inPalace&&link.house_b===id)}>{link.nom_b}</a>
            {' · Concubinage'}{link.source && <small> · {link.source}</small>}
          </li>)}{court.map(link=><li key={link.a+':'+link.b+':'+link.label}>
            <a href={relativesUrl(link.house_a,link.a)}>{link.nom_a}</a> · <a href={relativesUrl(link.house_b,link.b)}>{link.nom_b}</a>
            {' · '}{link.label}{link.source && <small> · {link.source}</small>}
          </li>)}</ul>
        </section>}
        {visibleBranches.length > 0 && (
          <>
            <h2>Branches familiales</h2>
            <p>
              Seuls les liens reconnus et publics figurent sur l’arbre.
            </p>
          </>
        )}
        {visibleBranches.map((b) => (
          <section key={b.id} id={b.id} className="panel lineage-branch">
            <h3>{b.members.some(p=>p.dyn_ref)?'Branche contemporaine · an 612':b.title}</h3>
            <DynastyTree mine={mine} members={b.members} links={b.links as DynastyRecord[]} focus={selected?.id} />
            <details>
              <summary>Voir les fiches de cette branche en liste</summary>
              <MemberLinks mine={mine} members={b.members} />
            </details>
          </section>
        ))}
        {view==='archives' && !visibleBranches.length && <Empty>Aucune branche d’archives publiée pour cette Maison.</Empty>}
        {view==='contemporaine' && !!isolated.length && (
          <section id="sans-lien" className="panel lineage-branch">
            <h2>Personnes sans branche connue</h2>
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
