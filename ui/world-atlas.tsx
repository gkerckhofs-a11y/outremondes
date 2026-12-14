import { armsPath, houseLabel } from '../lib/atlas-heraldry'
import { activeCollectiveClaims } from '../lib/collective-claims'
import { publicDiscoveryNotices } from '../lib/collective-discoveries'
import { RelatedChants } from './imperial-news'
import { rooms } from '../lib/court'
import { notFound } from 'next/navigation'
import { catalogue } from '../lib/catalogue'
import { chartedWorlds, approvedSystems, systemStories, type AtlasWorld } from '../lib/atlas'
import { atlasWarHref } from '../lib/atlas-routes'
import { registeredSystems, type RegisteredSystem } from '../lib/stellar-register'
import { pool } from '../lib/db'
import { gates, neighbours, networkUrl, ofPlace, systemById, systems } from '../lib/gate-network'
import { individualModule } from '../lib/individual-modules'
import { hasLandscape, observatoryData } from '../lib/observatoire'
import { Observatory } from './observatoire'
import { AtlasTravel, AtlasBack, AtlasMap, AtlasStellarExplorer, WorldBrowser, type MapItem } from './atlas-map'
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
  resources,
  noticeOnly,
}: {
  record: Record<string, any>
  profile?: string
  resources?: string
  noticeOnly?: boolean
}) {
  return (
    <div className="world-facts">
      {[
        // The founding preview already shows geography and production beside the plate.
        [noticeOnly ? 'Récit de l’expédition' : r.history ? 'Paysages et architecture' : 'Portrait du monde', !profile && r.geography],
        ['Histoire', r.history],
        ['Habitants et coutumes', r.custom],
        ['Tenues de cour', r.dress],
        ['Couleurs suggérées', r.palette?.join(' et ')],
        ['Figures héraldiques suggérées', r.figures?.join(' · ')],
        ['Spécialité', r.viability && !resources?.includes(r.viability) && r.viability],
        ['Accès', r.route?.replace('Porte du Ciel de Halys', 'Porte du Ciel d’Halys')],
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
function Neighbours({ system }: { system: RegisteredSystem }) {
  if(!system.traced)return <p className="notice">Aucune Porte du Ciel homologuée ne relie encore ce système au réseau cartographié.</p>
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
function ObservatoryEntry() {
  return <a className="observatory-entry" href="/atlas?vue=observatoire">
    <svg className="orbital-mark" viewBox="0 0 72 72" fill="none" stroke="currentColor" aria-hidden="true">
      <circle cx="36" cy="36" r="26"/><circle cx="36" cy="36" r="30" strokeDasharray="1 3"/>
      <ellipse cx="36" cy="36" rx="35" ry="12" transform="rotate(-32 36 36)"/>
      <path d="M36 16L39 33 51 36 39 39 36 56 33 39 21 36 33 33Z" fill="currentColor"/>
    </svg>
    <span><strong>Entrer dans l’Observatoire</strong>Survolez les mondes de l’Imperium et contemplez leurs paysages depuis l’orbite.</span>
    <span className="enter">Atlas 3D</span>
  </a>
}

const lean = (world: AtlasWorld): MapItem => ({
  id: world.id,
  name: world.name,
  formerName: world.record.formerName,
  art: hasLandscape(world),
  biome: world.biome,
  profile: world.profile,
  status: world.status,
  system: world.system,
  banner: world.banner,
  houseName: world.houseName ?? undefined,
  liegeName: world.liegeName ?? undefined,
  crest: world.holder
    ? armsPath(world.holder, world.houseImage, catalogue.houses.some(h => h.id === world.holder))
    : undefined,
})
export async function Atlas({
  id,
  systemId,
  departure,
  arrival,
  account,
  view,
}: {
  id?: string
  systemId?: string
  departure?: string
  arrival?: string
  account?: string
  view?: string
}) {
  const db = pool()
  if (!id && view === 'observatoire') {
    const [data, voyages] = await Promise.all([
      observatoryData(db), account ? individualModule(db, 'voyages') : null
    ])
    return <Observatory data={data} signedIn={!!account} voyages={!!voyages} duchies={catalogue.houses.map(h=>h.id)}/>
  }
  const [worlds, art] = await Promise.all([chartedWorlds(db), approvedSystems(db)])
  const browserItems=(items:typeof worlds)=>items.map(w=>account?{...lean(w),resources:w.sheet.resources}:lean({...w,profile:'',status:''}))
  const register=registeredSystems(worlds)
  const s = register.find((x) => x.id === systemId),
    p = worlds.find((x) => x.id === id)
  if (id === 'reseau')
    return (
      <Page
        title="Le réseau des Portes du Ciel"
        kicker="Atlas impérial"
        intro={`Les Passeurs relient ${systems.length} systèmes par ${gates.length} voies. Chacune se parcourt dans les deux sens.`}
      >
        <AtlasTravel />
        {account && <div className="atlas-route-intro"><p>Les liaisons ci-dessous décrivent le réseau répertorié. Leur accessibilité réelle et le prix du voyage sont vérifiés dans le bureau des voyages.</p><a className="button" href="/jeu/voyages">Mes voyages et réservations</a></div>}
        <a className="network-back" href="/atlas">
          ← Revenir à l’Atlas
        </a>
        <AtlasMap art={art} extended departure={departure} arrival={arrival} />
        <section className="system-branches" aria-labelledby="ramifications">
          <h2 id="ramifications">Ramifications par système</h2>
          <p>Choisissez un système pour découvrir ses mondes et les Portes du Ciel les plus proches.</p>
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
                  <a href={'/atlas/systemes/' + system.id}>Ouvrir la carte {ofPlace(system.name)}</a>
                </details>
              )
            })}
          </div>
        </section>
        {register.some(s=>!s.traced)&&<Panel title="Systèmes sans liaison homologuée">{register.filter(s=>!s.traced).map(s=><p key={s.id}><a href={'/atlas/systemes/'+s.id}>{s.name}</a> · aucun trajet calculable.</p>)}</Panel>}
      </Page>
    )
  if (id && !s && !p) notFound()
  if (p) {
    const sys = register.find((x) => x.name === p.system),
      siblings = worlds.filter((x) => x.system === p.system && x.id !== p.id)
    const canPlanJourney = account && await individualModule(db, 'voyages')
    return (
      <Page
        title={p.name}
        kicker={'Atlas impérial · ' + p.system}
        intro={p.biome || undefined}
      >
        <AtlasTravel />
        <nav className="atlas-crumb">
          <a href={'/atlas?vue=observatoire&monde='+encodeURIComponent(p.id)}>Observer en 3D</a> ·{' '}
          <a href="/atlas">Atlas impérial</a> › {sys?<a href={'/atlas/systemes/' + sys.id}>{sys.name}</a>:p.system}{' '}
          › {p.name}
        </nav>
        <div className={hasLandscape(p) ? 'atlas-spread' : undefined}>
          {hasLandscape(p) && (
            <figure className="atlas-surface">
              <img className="atlas-plate hero-plate" src={p.sheet.landscape}
                alt={p.sheet.alt}
                width={720} height={480} />
            </figure>
          )}
          <aside>
            {account && <h2>{p.status}</h2>}
            <h3>Ressources répertoriées</h3><p>{p.sheet.resources}</p>
            {account && <><h3>Production brute par cycle</h3><p>{p.sheet.production}</p>
            <a className="button secondary" href={atlasWarHref(sys?.id,p.id)}>Situer {p.name} dans la Salle de guerre</a></>}
            {p.holder && p.houseName ? (
              <a className="atlas-banner" href={'/maisons/' + encodeURIComponent(p.holder)}>
                <Emblem id={p.holder} name={p.houseName} image={p.houseImage ?? undefined} />
                <span>Maison titulaire<b>{houseLabel(p.houseName)}</b></span>
              </a>
            ) : <p>Les registres ne nomment aucun titulaire.</p>}
            {p.liege && p.liegeName && (
              <p>Maison suzeraine · <a href={'/maisons/' + encodeURIComponent(p.liege)}>{houseLabel(p.liegeName)}</a></p>
            )}
            {p.banner && p.banner !== p.holder && p.banner !== p.liege && <Banner id={p.banner} role="Bannière d’accueil" />}
            {account && <p>Contrôle du monde · {p.controller || 'Non consigné'}</p>}
            {p.holder && <p>Recrutement · {p.recruiting ? 'ouvert' : 'fermé'}</p>}
            {account && p.status === 'Disponible' && <a href="/fondation">Fonder une Maison</a>}
            {canPlanJourney && <p><a className="button" href={'/jeu/voyages?destination=' + encodeURIComponent(p.id)}>Préparer un voyage vers {p.name}</a></p>}
          </aside>
        </div>
        <AtlasBack fallback={sys?'/atlas/systemes/'+sys.id:'/atlas'} label="Revenir à la carte précédente" />
        {account?<><Panel title="Découvrir ce monde"><WorldDetails record={p.record} resources={p.sheet.resources} noticeOnly={p.noticeOnly}/></Panel><Panel title="Explorations et chroniques"><p>Les sites accessibles et les autorisations sont déterminés par votre position et votre personnage.</p><div className="actions"><a href="/jeu/exploration">Mon carnet d’exploration</a><a href="/jeu/professions?vue=expeditions">Bureau des Explorateurs</a><a href="/bibliotheque/mondes">Grande Bibliothèque · Livres du Monde</a></div><RelatedChants reference={p.id}/></Panel></>:<WorldDetails record={p.record} resources={p.sheet.resources} noticeOnly={p.noticeOnly}/>}
        {p.art && <details className="record"><summary>Observer {p.name} depuis l’orbite</summary><Plate id={p.id} alt={'Vue orbitale ' + ofPlace(p.name)}/></details>}
        <WorldRecord id={p.id} account={account} landscapeImage={p.publishedImage} />
        <Panel title="Poursuivre l’exploration">
          {siblings.length > 0 && <h3>Autres mondes de ce système</h3>}
          <div className="other-worlds">
            {siblings.map((w) => (
              <a key={w.id} href={'/atlas/' + w.id}>
                {hasLandscape(w) && <img src={w.sheet.landscape + '?largeur=250'} width={54} height={32} loading="lazy" alt="" />}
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
      <Page title={'Système ' + ofPlace(s.name)} kicker="Atlas impérial">
        <AtlasTravel />
        <nav className="atlas-crumb">
          <a href={'/atlas?vue=observatoire&systeme='+encodeURIComponent(s.id)}>Explorer en 3D</a> ·{' '}
          <a href="/atlas">Atlas impérial</a> › {s.name}
        </nav>
        <div className={art.includes(s.id) ? 'atlas-spread' : undefined}>
          {art.includes(s.id) && (
            <Plate id={s.id} alt={'Carte stellaire du système ' + ofPlace(s.name)} system hero />
          )}
          <aside>
            <h2>{s.name === 'Solance' ? 'Siège impérial' : 'Archives du système'}</h2>
            <p>{systemStories[s.id]??'Ce système figure au registre des mondes connus. Ses archives cartographiques restent à compléter.'}</p>
            {h && <Banner id={h.id} role="Maison ducale d’origine" />}
          </aside>
        </div>
        <nav className="subnav"><AtlasBack fallback="/atlas" label="Revenir à la carte précédente" />{account && <a href={atlasWarHref(s.id)}>Situer ce système dans la Salle de guerre</a>}</nav>
        <Neighbours system={s} />
        <Panel title="Planètes">
          <WorldBrowser local narrative={!account} exploration={Boolean(account)} items={browserItems(worlds.filter(w=>w.system===s.name))} />
        </Panel>
      </Page>
    )
  }
  const [publishedDiscoveries, publishedClaims] = await Promise.all([publicDiscoveryNotices(db),activeCollectiveClaims(db)])
  const knownIds=new Set(worlds.map(w=>w.id))
  const discoveries=publishedDiscoveries.filter(d=>knownIds.has(d.world))
  const claims=publishedClaims.filter(c=>knownIds.has(c.world_id))
  if(account && view==='mondes')return <Page title="Les Mondes" kicker="Atlas impérial" intro={worlds.length+' mondes répertoriés dans les registres accessibles.'}><AtlasTravel/><Panel title="Catalogue des mondes"><WorldBrowser exploration items={browserItems(worlds)}/></Panel><p><a href="/atlas">Revenir à la carte stellaire</a></p></Page>
  const discoveryPanels=<>
    <Panel title="Découvertes publiées">
      {!discoveries.length&&<p>Aucune nouvelle découverte officiellement publiée.</p>}
      {discoveries.map(discovery=><article key={discovery.expedition} className="article"><h3><a href={'/atlas/'+encodeURIComponent(discovery.world)}>{discovery.name}</a> · {discovery.system_name}</h3><p>{discovery.public_notice}</p>{claims.filter(claim=>claim.expedition===discovery.expedition).map(claim=><details className="record" key={claim.id}><summary>Revendication de {claim.house_name} · jusqu’au cycle {claim.until_cycle-1}</summary><p>{claim.declaration}</p></details>)}</article>)}
    </Panel>
    {claims.some(claim=>!claim.expedition)&&<Panel title="Revendications sur les mondes d’expansion">{claims.filter(claim=>!claim.expedition).map(claim=><article className="article" key={claim.id}><h3><a href={'/atlas/'+encodeURIComponent(claim.world_id)}>{claim.world}</a> · {claim.house_name}</h3><p>{claim.declaration}</p><p>Jusqu’au cycle {claim.until_cycle-1} inclus.</p></article>)}</Panel>}
  </>
  if(account && view==='decouvertes')return <Page title="Registre des découvertes" kicker="Atlas impérial" intro="Les mondes révélés et les revendications officiellement publiées."><AtlasTravel/>{discoveryPanels}<p>Les recherches, localisations et rapports confidentiels restent dans votre Astrolabe ou votre carnet d’expédition.</p><div className="actions"><a href="/jeu/secrets?vue=localisations">Mes localisations</a><a href="/jeu/exploration">Mes expéditions</a></div></Page>
  if(account)return <Page room={rooms.atlas} title="L’Atlas d’Outreciel" kicker="Les chemins de l’Imperium" intro={register.length+' systèmes répertoriés ('+systems.length+' tracés), '+worlds.length+' mondes et '+gates.length+' liaisons entre les Portes du Ciel.'}>
    <AtlasTravel/>
    <ObservatoryEntry/>
    <p className="atlas-lead">Sélectionnez un système sur la carte pour découvrir ses mondes. Le blason indique le berceau d’une Maison ducale, et non son contrôle territorial actuel.</p>
    <AtlasStellarExplorer art={art} items={browserItems(worlds)}/>
    <div className="atlas-destination-grid">
      <a href="/atlas?vue=mondes"><strong>Les Mondes</strong><span>Catalogue, ressources, cultures et territoires</span></a>
      <a href="/atlas/reseau"><strong>Voyages</strong><span>Portes du Ciel et réservations</span></a>
      <a href="/jeu/secrets"><strong>Astrolabe</strong><span>Interroger les coordonnées et poursuivre mes recherches</span></a>
      <a href="/jeu/exploration"><strong>Expéditions</strong><span>Sites connus, carnets et missions</span></a>
      <a href="/atlas?vue=decouvertes"><strong>Découvertes</strong><span>{discoveries.length} notice(s) publiée(s) · registre officiel</span></a>
      <a href={atlasWarHref()}><strong>Salle de guerre de Ma Maison</strong><span>Consulter la situation militaire et les ordres selon mes droits ↗</span></a>
    </div>
  </Page>
  return (
    <Page
      room={rooms.atlas}
      title="L’Atlas d’Outreciel"
      kicker="Les chemins de l’Imperium"
      intro={`${register.length} systèmes, ${worlds.length} mondes répertoriés et ${gates.length} liaisons entre les Portes du Ciel.`}
    >
      <AtlasTravel />
      <ObservatoryEntry/>
      <AtlasMap art={art} />
      <div className="atlas-systems">
        {register.map((s) => (
          <a key={s.id} href={'/atlas/systemes/' + s.id}>
            {s.name}{!s.traced?' · sans tracé':''}
          </a>
        ))}
      </div>
      <p>
        Près d’une étoile, le blason désigne la Maison ducale qui y a son berceau.
        Pour savoir à qui revient le titre d’un monde, consultez son registre.
      </p>
      {(discoveries.length>0||claims.some(claim=>!claim.expedition))&&discoveryPanels}
      <Panel title="Catalogue des mondes">
        <WorldBrowser narrative={!account} items={browserItems(worlds)} />
      </Panel>
    </Page>
  )
}
