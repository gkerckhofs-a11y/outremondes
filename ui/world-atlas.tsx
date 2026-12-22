import { WorldResources } from './resource-medal'
import {comptoirPath,comptoirEnabled} from '../lib/comptoirs-rules'
import { armsPath, houseLabel } from '../lib/atlas-heraldry'
import { activeCollectiveClaims } from '../lib/collective-claims'
import { publicDiscoveryNotices } from '../lib/collective-discoveries'
import { RelatedChants } from './imperial-news'
import { rooms } from '../lib/court'
import { notFound } from 'next/navigation'
import { catalogue } from '../lib/catalogue'
import { chartedWorlds, approvedSystems, systemStories, type AtlasWorld } from '../lib/atlas'
import { claimsPath } from '../lib/palace-routes'
import { atlasWarHref } from '../lib/atlas-routes'
import { registeredSystems, type RegisteredSystem } from '../lib/stellar-register'
import { publishedNetwork, pendingPassages } from '../lib/marches'
import {imperialShops} from '../lib/comptoirs-rules'
import { pool, rows, type Actor } from '../lib/db'
import { ofPlace, type GateNetwork } from '../lib/gate-network'
import { individualModule } from '../lib/individual-modules'
import orbits from '../data/atlas/index.json'
import { hasLandscape, observatoryData } from '../lib/observatoire'
import { AtlasResume } from './atlas-resume'
import { Observatory } from './observatoire'
import { AtlasTravel, AtlasBack, AtlasMap, AtlasStellarExplorer, WorldBrowser, type MapItem } from './atlas-map'
import { Emblem, Form, Btn, Page, Panel } from './shared'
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
          <section key={k} className={v===r.geography ? 'world-portrait' : undefined}>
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
function Neighbours({ system,net }: { system: RegisteredSystem; net: GateNetwork }) {
  const {neighbours, networkUrl,systemById}=net
  if(!system.traced || !neighbours.get(system.id)?.length)return <p className="notice">Aucune Porte du Ciel homologuée ne relie encore ce système au réseau cartographié.</p>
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
  return <a className="observatory-entry" href="/atlas">
    <svg className="orbital-mark" viewBox="0 0 72 72" fill="none" stroke="currentColor" aria-hidden="true">
      <circle cx="36" cy="36" r="26"/><circle cx="36" cy="36" r="30" strokeDasharray="1 3"/>
      <ellipse cx="36" cy="36" rx="35" ry="12" transform="rotate(-32 36 36)"/>
      <path d="M36 16L39 33 51 36 39 39 36 56 33 39 21 36 33 33Z" fill="currentColor"/>
    </svg>
    <span><strong>Entrer dans l’Observatoire</strong>Survolez les mondes de l’Imperium et contemplez leurs paysages depuis l’orbite.</span>
    <span className="enter">Atlas 3D</span>
  </a>
}
function hasOrbitalPlate(world: AtlasWorld) {
  return Boolean(world.art && !world.noticeOnly && Object.hasOwn(orbits,'p/'+world.id))
}

const lean = (world: AtlasWorld): MapItem => ({
  id: world.id,
  name: world.name,
  formerName: world.record.formerName,
  art: hasLandscape(world),
  orbitalArt:hasOrbitalPlate(world),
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
import {related} from '../lib/initial-profiles'
import {situation} from '../lib/college-watch'
import {bulletin} from '../lib/college-surveys'

export async function Atlas({
  id,
  systemId,
  departure,
  arrival,
  account,
  actor,
  view,
}: {
  id?: string
  systemId?: string
  departure?: string
  arrival?: string
  account?: string
  actor?: Actor | null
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
  const net=await publishedNetwork(db)
  const { systems,systemById,neighbours,networkUrl }=net
  const pending=actor && id==='reseau' ? await pendingPassages(db,actor) : []
  const register=registeredSystems(worlds,systems)
  const s = register.find((x) => x.id === systemId),
    p = worlds.find((x) => x.id === id)
  if (id === 'reseau')
    return (
      <Page
        title="Le réseau des Portes du Ciel"
        kicker="Atlas impérial"
        intro="Sous la garde des Passeurs, les Portes du Ciel ouvrent des chemins entre les étoiles. Leurs voies se parcourent dans les deux sens, reliant les peuples, les voyageurs et les destins de l’Imperium."
      >
        <AtlasTravel />
        {account && <div className="atlas-route-intro"><p><strong>Le transport de votre personnage.</strong> Voyagez vers un autre monde pour y explorer un site ou utiliser un établissement, selon votre métier et vos accès. La carte 3D indique le prix en crédits et la durée, puis permet de confirmer le départ.</p><p>La carte ci-dessous permet de comparer les passages entre les systèmes. Tracer un itinéraire ne réserve aucun voyage et ne déplace pas votre personnage.</p><div className="actions">
          {await individualModule(db, 'voyages') && <a className="button" href="/jeu/voyages?vue=atlas">Préparer un voyage en 3D</a>}
          <a className="button" href="/jeu/voyages">Mes billets sur la carte 3D</a></div></div>}
        {!!pending.length && <Panel title="Homologation des Passeurs">
          <p>Les deux seuils sont publiés. Confirmer une liaison ouvre le tracé aux voyageurs, sous réserve de leurs autorisations de passage.</p>
          {pending.map(({a,b})=><Form key={a+'|'+b} action="homologuer-porte" back="/atlas/reseau" values={{depart:a,arrivee:b}}>
            <label><input type="checkbox" name="confirmer" value="oui" required/> Les Passeurs attestent le passage {a} — {b} dans les deux sens.</label>
            <Btn>Homologuer {a} — {b}</Btn>
          </Form>)}
        </Panel>}
        <AtlasResume className="network-back">← Revenir à l’Atlas</AtlasResume>
        <AtlasMap chart={systems} art={art} extended departure={departure} arrival={arrival} />
        {systems.some(s=>s.anchor) && <p className="notice">Les Marches · {systems.length} systèmes connus, {net.gates.length} liaisons homologuées. Seuls les passages attestés par les Passeurs permettent la traversée.</p>}
        <section className="system-branches"  aria-labelledby="ramifications">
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
    const sanitary=account?await individualModule(db,'santé'):null
    const order=sanitary?await rows(db,'SELECT scope,expires,reason FROM college_orders WHERE cycle=$1 AND world=$2 AND released IS NULL AND expires>now()',[sanitary.cycle,p.id]):[]
    const localAlert=sanitary?await situation(db,p.id):null
    const report=account?await bulletin(db,p.id):null
    const addresses=account&&comptoirEnabled()?await rows<{shop:string}>(db,'SELECT shop FROM comptoir_addresses WHERE world=$1',[p.id]):[]
    const localStores=imperialShops.filter(shop=>addresses.some(a=>a.shop===shop.id))
    const canPlanJourney = account && sys && net.shortestRoutes('solance',sys.id).length>0 && await individualModule(db, 'voyages')
    const worldClaims=(await activeCollectiveClaims(db)).filter(c=>c.world_id===p.id)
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
          {account&&comptoirEnabled()&&<> · <a href={comptoirPath+'?monde='+encodeURIComponent(p.id)}>Commerces de ce monde</a></>}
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
            <h3>Ressources répertoriées</h3><WorldResources text={p.sheet.resources}/>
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
            {canPlanJourney && <p><a className="button" href={'/jeu/voyages?vue=atlas&monde=' + encodeURIComponent(p.id)}>Préparer un voyage vers {p.name}</a></p>}
          </aside>
        </div>
        {localStores.length>0&&<nav className="world-stores" aria-label="Comptoirs de ce monde">{localStores.map(shop=>
          <a key={shop.id} href={comptoirPath+'?boutique='+encodeURIComponent(shop.id)}>
            {shop.art&&<img src={shop.art} alt=""/>}<span>Découvrir la boutique</span><strong>{shop.name} →</strong>
          </a>)}</nav>}
        {worldClaims.length>0&&<Panel title="Prétentions des Maisons"><p>Les déclarations consignées ici expriment des ambitions territoriales. Elles ne valent ni titre de propriété ni réservation.</p>{worldClaims.map(c=><details key={c.id} className="record"><summary>Maison {c.house_name} · jusqu’au cycle {c.until_cycle-1}</summary><p>{c.declaration}</p></details>)}{account&&<p><a href={claimsPath}>Registre des revendications de ma Maison</a></p>}</Panel>}
        <AtlasBack fallback={sys?'/atlas/systemes/'+sys.id:'/atlas'} label="Revenir à la carte précédente" />
        {account&&<details className="panel"><summary>Collège impérial de médecine · {report?report.label:'Expertise en attente'}</summary>
          {localAlert&&<p>{['Cas isolé','Foyer local'].includes(localAlert.alert)?'Veille en cours':localAlert.alert}</p>}
          {order.map(o=><p key={o.scope}>Mesure {o.scope} · {o.reason} · jusqu’au {new Date(o.expires).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})}</p>)}
          {report?<><p>{report.climate} · Indice {report.grade} sur 6 · {new Date(report.date).toLocaleDateString('fr-BE',{timeZone:'Europe/Brussels'})}</p>
            <p>Risque de base · {report.percent} %. En cas d’épidémie, le taux passe à 25 % si la Régie a activé les scènes.</p>
            <a href={'/bibliotheque/medecine?q='+encodeURIComponent(related[report.climate]??report.climate)+'#registre'}>Consulter les notices du milieu</a></>:<p>Le Collège n’a pas encore établi de bulletin pour ce monde. Le risque reste inconnu.</p>}
        </details>}
        {account?<><Panel title="Découvrir ce monde"><WorldDetails record={p.record} resources={p.sheet.resources} noticeOnly={p.noticeOnly}/></Panel><Panel title="Explorations et chroniques"><p>Les sites accessibles et les autorisations sont déterminés par votre position et votre personnage.</p><div className="actions"><a href="/jeu/exploration">Mon carnet d’exploration</a><a href="/jeu/professions?vue=expeditions">Bureau des Explorateurs</a><a href="/bibliotheque/mondes">Grande Bibliothèque · Livres du Monde</a></div><RelatedChants reference={p.id}/></Panel></>:<WorldDetails record={p.record} resources={p.sheet.resources} noticeOnly={p.noticeOnly}/>}
        {hasOrbitalPlate(p) && <details className="record"><summary>Observer {p.name} depuis l’orbite</summary><Plate id={p.id} alt={'Vue orbitale ' + ofPlace(p.name)}/></details>}
        <WorldRecord id={p.id} account={account} landscapeImage={p.publishedImage} />
        <Panel title="Poursuivre l’exploration">
          {siblings.length > 0 && <h3>Autres mondes de ce système</h3>}
          <div className="other-worlds">
            {siblings.map((w) => (
              <a key={w.id} href={'/atlas/' + w.id}>
                {hasOrbitalPlate(w)?<img className="atlas-related-orbit" src={'/planche/p/'+encodeURIComponent(w.id)+'?largeur=250'} width={72} height={48} loading="lazy" alt=""/>:hasLandscape(w)&&<img src={w.sheet.landscape+'?largeur=250'} width={54} height={32} loading="lazy" alt=""/>}
                {w.name}
              </a>
            ))}
          </div>
          {sys && <Neighbours net={net} system={sys} />}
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
        <Neighbours net={net} system={s} />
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
  if(view==='mondes')return <Page title="Les Mondes" kicker="Atlas impérial" intro="Des berceaux des grandes Maisons aux terres encore sans bannière, les archives impériales racontent les mondes connus, leurs peuples et les richesses qu’ils recèlent."><AtlasTravel/><Panel title="Catalogue des mondes"><a href="/bibliotheque/medecine#registre">Consulter les affections par milieu</a><WorldBrowser narrative={!account} exploration={!!account} items={browserItems(worlds)}/></Panel><p><AtlasResume>Revenir à la carte stellaire</AtlasResume></p></Page>
  const discoveryPanels=<>
    <Panel title="Découvertes publiées">
      {!discoveries.length&&<p>Aucune nouvelle découverte officiellement publiée.</p>}
      {discoveries.map(discovery=><article key={discovery.expedition} className="article"><h3><a href={'/atlas/'+encodeURIComponent(discovery.world)}>{discovery.name}</a> · {discovery.system_name}</h3><p>{discovery.public_notice}</p>{claims.filter(claim=>claim.expedition===discovery.expedition).map(claim=><details className="record" key={claim.id}><summary>Revendication de {claim.house_name} · jusqu’au cycle {claim.until_cycle-1}</summary><p>{claim.declaration}</p></details>)}</article>)}
    </Panel>
    {claims.some(claim=>!claim.expedition)&&<Panel title="Revendications sur les mondes d’expansion">{claims.filter(claim=>!claim.expedition).map(claim=><article className="article" key={claim.id}><h3><a href={'/atlas/'+encodeURIComponent(claim.world_id)}>{claim.world}</a> · {claim.house_name}</h3><p>{claim.declaration}</p><p>Jusqu’au cycle {claim.until_cycle-1} inclus.</p></article>)}</Panel>}
  </>
  if(account && view==='decouvertes')return <Page title="Registre des découvertes" kicker="Atlas impérial" intro="À mesure que les explorateurs repoussent les frontières du savoir, leurs découvertes et les prétentions des Maisons viennent enrichir les annales de l’Imperium."><AtlasTravel/>{discoveryPanels}<p>Vos localisations demeurent à l’abri dans votre Nexus. Les rapports confidentiels restent dans votre carnet d’expédition.</p><div className="actions"><AtlasResume>Revenir à la carte stellaire</AtlasResume><a href="/jeu/secrets?vue=localisations">Mes localisations</a><a href="/jeu/exploration">Mes expéditions</a></div></Page>
  if(account)return <Page room={rooms.atlas} title="L’Atlas d’Outreciel" kicker="Les chemins de l’Imperium" intro="Parcourez les mondes de l’Imperium, suivez les voies ancestrales des Portes du Ciel et laissez votre regard se perdre au-delà des frontières connues. Bien des étoiles attendent encore que leur histoire soit révélée.">
    <AtlasTravel/>
    <ObservatoryEntry/>
    <p className="atlas-lead">Sur la carte stellaire, chaque blason rappelle le berceau d’une Maison ducale. Ouvrez un système pour découvrir les mondes qui le composent et les Maisons qui les gouvernent.</p>
    <AtlasStellarExplorer chart={systems} art={art} items={browserItems(worlds)}/>
    <div className="atlas-destination-grid">
      <a href="/atlas?vue=mondes"><strong>Les Mondes</strong><span>Catalogue, ressources, cultures et territoires</span></a>
      <a href="/jeu/voyages"><strong>Voyages</strong><span>Transport du personnage, itinéraires et réservations</span></a>
      <a href="/jeu/secrets"><strong>Astrolabe</strong><span>Interroger les coordonnées et poursuivre mes recherches</span></a>
      <a href="/jeu/exploration"><strong>Expéditions</strong><span>Sites connus, carnets et missions</span></a>
      <a href="/atlas?vue=decouvertes"><strong>Découvertes</strong><span>Les horizons révélés par les explorateurs</span></a>
      <a href={atlasWarHref()}><strong>Salle de guerre de Ma Maison</strong><span>Consulter la situation militaire et les ordres selon mes droits ↗</span></a>
    </div>
  </Page>
  return (
    <Page
      room={rooms.atlas}
      title="L’Atlas d’Outreciel"
      kicker="Les chemins de l’Imperium"
      intro="Parcourez les mondes de l’Imperium, suivez les voies ancestrales des Portes du Ciel et laissez votre regard se perdre au-delà des frontières connues. Bien des étoiles attendent encore que leur histoire soit révélée."
    >
      <AtlasTravel />
      <ObservatoryEntry/>
      <AtlasMap chart={systems} art={art} />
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
      <Panel title="Catalogue des mondes"><a href="/bibliotheque/medecine#registre">Consulter les affections par milieu</a>
        <WorldBrowser narrative={!account} items={browserItems(worlds)} />
      </Panel>
    </Page>
  )
}
