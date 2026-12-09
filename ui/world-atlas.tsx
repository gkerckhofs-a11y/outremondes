import { activeCollectiveClaims } from '../lib/collective-claims'
import { publicDiscoveryNotices } from '../lib/collective-discoveries'
import { RelatedChants } from './imperial-news'
import { rooms } from '../lib/court'
import { notFound } from 'next/navigation'
import { catalogue } from '../lib/catalogue'
import { chartedWorlds, approvedSystems, systemStories, type AtlasWorld } from '../lib/atlas'
import { warWorldHref } from '../lib/world-sheet'
import { pool } from '../lib/db'
import { gates, neighbours, networkUrl, systemById, systems } from '../lib/gate-network'
import { individualModule } from '../lib/individual-modules'
import { yields } from '../lib/welcome-catalogue'
import { AtlasTravel, AtlasBack, AtlasMap, WorldBrowser, type MapItem } from './atlas-map'
import { Emblem, Page, Panel } from './shared'
import { WorldRecord } from './reception'
export function Plate({
  id,
  system = false,
  alt,
  hero = false,
}: {
  id: string
  system?: boolean
  alt: string
  hero?: boolean
}) {
  return (
    <img
      className={'atlas-plate' + (hero ? ' hero-plate' : '')}
      src={'/planche/' + (system ? 's/' : 'p/') + id}
      width={720}
      height={390}
      alt={alt}
      loading={hero ? 'eager' : 'lazy'}
    />
  )
}
export function WorldDetails({
  record: r,
  profile,
}: {
  record: Record<string, any>
  profile?: string
}) {
  return (
    <div className="world-facts">
      {[
        ['Géographie et architecture', r.geography],
        ['Histoire', r.history],
        ['Habitants et coutumes', r.custom],
        ['Tenues de cour', r.dress],
        ['Couleurs suggérées', r.palette?.join(' et ')],
        ['Figures suggérées', r.figures?.join(' · ')],
        ['Spécialité', r.viability],
        ['Accès au monde', r.route],
        ['Production brute par cycle', profile && yields[profile]],
      ]
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <section key={k}>
            <h3>{k}</h3>
            <p>{v}</p>
          </section>
        ))}
    </div>
  )
}
function Banner({ id, role }: { id: string; role: string }) {
  const h = catalogue.houses.find((x) => x.id === id)
  return h ? (
    <a className="atlas-banner" href={'/maisons/' + id}>
      <Emblem id={id} name={h.name} />
      <span>
        {role}
        <b>Maison {h.name}</b>
      </span>
    </a>
  ) : null
}
function Neighbours({ system }: { system: (typeof catalogue.systems)[number] }) {
  return (
    <nav className="gate-links" aria-label="Destinations par la Porte du Ciel">
      <strong>Porte du Ciel</strong>
      {neighbours.get(system.id)!.map((id) => (
        <a key={id} href={'/atlas/systemes/' + id}>
          {systemById.get(id)!.name} ↗
        </a>
      ))}
      <a href={networkUrl(system.id)}>Voir toutes les ramifications</a>
    </nav>
  )
}
const lean = ({
  id,
  name,
  biome,
  profile,
  status,
  system,
  banner,
  record,
}: AtlasWorld): MapItem => ({
  id,
  name,
  formerName: record.formerName,
  art: true,
  biome,
  profile,
  status,
  system,
  banner,
})
export async function Atlas({
  id,
  systemId,
  departure,
  arrival,
  account,
}: {
  id?: string
  systemId?: string
  departure?: string
  arrival?: string
  account?: string
}) {
  const db = pool(),
    [worlds, art] = await Promise.all([chartedWorlds(db), approvedSystems(db)])
  const browserItems=(items:typeof worlds)=>items.map(w=>lean(account?w:{...w,profile:'',status:''}))
  const s = catalogue.systems.find((x) => x.id === systemId),
    p = worlds.find((x) => x.id === id)
  if (id === 'reseau')
    return (
      <Page
        title="Le réseau des Portes du Ciel"
        kicker="Atlas impérial"
        intro={`${systems.length} systèmes et ${gates.length} liaisons publiques. Chaque trait relie deux portes dans les deux sens.`}
      >
        <AtlasTravel />
        <a className="network-back" href="/atlas">
          ← Revenir à l’Atlas
        </a>
        <AtlasMap art={art} extended departure={departure} arrival={arrival} />
        <section className="system-branches" aria-labelledby="ramifications">
          <h2 id="ramifications">Ramifications par système</h2>
          <p>Ouvrez un système pour retrouver ses portes voisines et ses mondes publics.</p>
          <div className="branch-grid">
            {systems.map((system) => {
              const local = worlds.filter((w) => w.system === system.name)
              const adjacent = neighbours.get(system.id)!
              return (
                <details key={system.id} className="branch" open={system.id === departure}>
                  <summary>
                    <strong>{system.name}</strong>{' '}
                    <span>
                      {adjacent.length} liaison{adjacent.length > 1 ? 's' : ''} · {local.length}{' '}
                      monde{local.length > 1 ? 's' : ''}
                    </span>
                  </summary>
                  <h3>Portes voisines</h3>
                  <ul className="branch-links">
                    {adjacent.map((id) => (
                      <li key={id}>
                        <a href={networkUrl(system.id, id)}>{systemById.get(id)!.name}</a>
                      </li>
                    ))}
                  </ul>
                  <h3>Mondes du système</h3>
                  <ul className="branch-links">
                    {local.map((w) => (
                      <li key={w.id}>
                        <a href={'/atlas/' + w.id}>{w.name}</a>
                      </li>
                    ))}
                  </ul>
                  <a href={'/atlas/systemes/' + system.id}>Ouvrir la carte de {system.name}</a>
                </details>
              )
            })}
          </div>
        </section>
      </Page>
    )
  if (id && !s && !p) notFound()
  if (p) {
    const sys = catalogue.systems.find((x) => x.name === p.system),
      siblings = worlds.filter((x) => x.system === p.system && x.id !== p.id)
    const canPlanJourney = account && await individualModule(db, 'voyages')
    return (
      <Page
        title={p.name}
        kicker={'Atlas impérial · ' + p.system}
        intro={p.record.geography ? undefined : p.biome}
      >
        <AtlasTravel />
        <nav className="atlas-crumb">
          <a href="/atlas">Atlas impérial</a> › {sys?<a href={'/atlas/systemes/' + sys.id}>{sys.name}</a>:p.system}{' '}
          › {p.name}
        </nav>
        <div className="atlas-spread">
          <figure className="atlas-surface"><img className="atlas-plate hero-plate" src={p.sheet.landscape} alt={p.sheet.alt} width={720} height={480}/><figcaption>Paysage de {p.name}</figcaption></figure>
          <aside>
            {account && <h2>{p.status}</h2>}
            <h3>Ressources répertoriées</h3><p>{p.sheet.resources}</p>
            {account && <><h3>Production brute par cycle</h3><p>{p.sheet.production}</p>
            <a className="button secondary" href={warWorldHref(sys?.id??'',p.id)}>Situer {p.name} sur la carte de guerre</a></>}
            <p>{p.biome}</p>
            {p.banner && <Banner id={p.banner} role="Bannière d’accueil" />}
            <p>
              Titre légitime ·{' '}
              {p.holder ? (
                <a href={'/maisons/' + p.holder}>{p.houseName}</a>
              ) : (
                'Aucun titulaire publié'
              )}
            </p>
            {p.holder && (
              <Emblem id={p.holder} name={p.houseName!} image={p.houseImage ?? undefined} />
            )}
            {p.liege && <Banner id={p.liege} role="Suzeraineté publiée" />}
            {account && <p>Contrôle public · {p.controller || 'Non documenté'}</p>}
            {p.holder && <p>Recrutement · {p.recruiting ? 'ouvert' : 'fermé'}</p>}
            {account && p.status === 'Disponible' && <a href="/fondation">Découvrir la fondation</a>}
            {canPlanJourney && <p><a href={'/jeu/voyages?destination=' + encodeURIComponent(p.id)}>Préparer un voyage vers {p.name}</a></p>}
          </aside>
        </div>
        <AtlasBack fallback={sys?'/atlas/systemes/'+sys.id:'/atlas'} label="Revenir à la carte précédente" />
        {account && <><p><a href="/bibliotheque/mondes">Grande Bibliothèque · Livres du Monde</a></p><RelatedChants reference={p.id}/></>}
        <WorldDetails record={p.record} />
        {p.art && <details className="record"><summary>Observer {p.name} depuis l’orbite</summary><Plate id={p.id} alt={'Vue orbitale de '+p.name}/></details>}
        {p.record.geography && !p.record.history && (
          <p>
            Les archives publiques peuvent être complétées par une chronique reçue par la régie.
          </p>
        )}
        <WorldRecord id={p.id} account={account}/>
        <Panel title="Poursuivre l’exploration">
          <h3>Autres mondes de ce système</h3>
          <div className="other-worlds">
            {siblings.map((w) => (
              <a key={w.id} href={'/atlas/' + w.id}>
                <img src={w.sheet.landscape} width={54} height={32} loading="lazy" alt="" />
                {w.name}
              </a>
            ))}
          </div>
          {sys && <Neighbours system={sys} />}
        </Panel>
      </Page>
    )
  }
  if (s) {
    const h = catalogue.houses.find((h) => h.home === s.name)
    return (
      <Page title={'Système de ' + s.name} kicker="Atlas impérial">
        <AtlasTravel />
        <nav className="atlas-crumb">
          <a href="/atlas">Atlas impérial</a> › {s.name}
        </nav>
        <div className="atlas-spread">
          {art.includes(s.id) && (
            <Plate id={s.id} alt={'Planche stellaire du système de ' + s.name} system hero />
          )}
          <aside>
            <h2>{s.name === 'Solance' ? 'Siège impérial' : 'Archives du système'}</h2>
            <p>{systemStories[s.id]}</p>
            {h && <Banner id={h.id} role="Association ducale historique" />}
          </aside>
        </div>
        <nav className="subnav"><AtlasBack fallback="/atlas" label="Revenir à la carte précédente" />{account && <a href={'/carte?systeme='+s.id}>Carte stratégique du système</a>}</nav>
        <Neighbours system={s} />
        <Panel title="Planètes">
          <WorldBrowser local narrative={!account} items={browserItems(worlds.filter(w=>w.system===s.name))} />
        </Panel>
      </Page>
    )
  }
  const [discoveries, claims] = await Promise.all([publicDiscoveryNotices(db),activeCollectiveClaims(db)])
  return (
    <Page
      room={rooms.atlas}
      title="L’Atlas d’Outreciel"
      kicker="Les chemins de l’Imperium"
      intro={`${systems.length} systèmes, ${worlds.length} mondes publics et ${gates.length} liaisons entre les Portes du Ciel.`}
    >
      <AtlasTravel />
      {account && <nav className="subnav"><a href="/carte">Carte stratégique de l’Imperium</a></nav>}
      <AtlasMap art={art} />
      <div className="atlas-systems">
        {catalogue.systems.map((s) => (
          <a key={s.id} href={'/atlas/systemes/' + s.id}>
            {s.name}
          </a>
        ))}
      </div>
      <p>
        Le blason voisin d’une étoile indique une association historique. La bannière d’accueil, le
        titre et le contrôle sont précisés séparément sur la fiche du monde.
      </p>
      {discoveries.length>0 && <Panel title="Découvertes publiées">
        {discoveries.map(discovery=><article key={discovery.expedition}>
          <h3><a href={'/atlas/'+encodeURIComponent(discovery.world)}>{discovery.name}</a> · {discovery.system_name}</h3>
          <p>{discovery.public_notice}</p>
          {claims.filter(claim=>claim.expedition===discovery.expedition).map(claim=><details className="record" key={claim.id}>
            <summary>Revendication de {claim.house_name} · jusqu’au cycle {claim.until_cycle-1}</summary>
            <p>{claim.declaration}</p>
          </details>)}
        </article>)}
      </Panel>}
      {claims.some(claim=>!claim.expedition) && <Panel title="Revendications sur les mondes d’expansion">
        {claims.filter(claim=>!claim.expedition).map(claim=><article key={claim.id}>
          <h3><a href={'/atlas/'+encodeURIComponent(claim.world_id)}>{claim.world}</a> · {claim.house_name}</h3>
          <p>{claim.declaration}</p><p>Jusqu’au cycle {claim.until_cycle-1} inclus.</p>
        </article>)}
      </Panel>}
      <Panel title="Catalogue des mondes">
        <WorldBrowser narrative={!account} items={browserItems(worlds)} />
      </Panel>
    </Page>
  )
}
