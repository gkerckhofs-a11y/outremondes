import { warHref } from '../lib/palace-routes'
import { latestCycle,activeMember } from '../lib/economy-ledger'
import { warEnabled } from '../lib/war-command'
import { notFound } from 'next/navigation'
import { chartedWorlds } from '../lib/atlas'
import { campaignExercise, exerciseLegion, exerciseTitle } from '../lib/campaign-exercise'
import { publishedCampaigns, readCampaignChapter } from '../lib/campaign-replay'
import { allowed, pool, type Actor } from '../lib/db'
import { systems } from '../lib/gate-network'
import { formationExercise } from '../lib/formation-exercise'
import { warTable } from '../lib/war-table'
import { CampaignReplay } from './campaign-replay'
import { Page } from './shared'
import { WarTable } from './war-table'
import { WarNavigation } from './palace-header'
import { WarReplay3D } from './war-replay-3d'

const exercisePath='/decouvrir/campagne-de-ronce'
const manoeuvresPath='/carte/manoeuvres'

function Archives({cycles,base,projection,cycle,palace}:{cycles:number[];base:string;projection:boolean;cycle?:number;palace?:boolean}) {
  if (!cycles.length) return null
  return <form className="campaign-choose" method="get" action={base}>
    {palace && <input type="hidden" name="onglet" value="guerre"/>}{projection && <input type="hidden" name="vue" value="projection"/>}
    <label>Archives de campagne <select aria-label="Archives de campagne" name="cycle" defaultValue={cycle ?? ''} required>
      <option value="" disabled>Choisir un cycle publié</option>{cycles.map(n=><option value={n} key={n}>Cycle {n}</option>)}
    </select></label><button className="btn">Relire le cycle</button>
  </form>
}

export async function CampaignExercisePage() {
  const art=new Set((await chartedWorlds(pool())).map(w=>w.id))
  return <Page title={exerciseTitle} kicker="Exercice dans le système de Meros">
    <nav className="subnav"><a href={manoeuvresPath}>Manœuvres des trois Maisons</a><a href="/carte?systeme=meros">Carte stratégique de Meros</a><a href="/jeu/table-de-guerre">Table de guerre</a><a href="/atlas/systemes/meros">Atlas de Meros</a></nav>
    <p>Depuis Ilyne, la Maison Valdrenn envoie la Légion des Verrières prendre Ronce, un fief d’Ordan. À Sélas, une seconde garnison d’Ordan tient encore position.</p>
    <CampaignReplay chapters={campaignExercise(art)} preferredArmy={exerciseLegion}/>
  </Page>
}

export async function WarAtlas({a,staff=false,presentation=false,official=false,palace=false,archive,formation,systemId,worldId,orbit}: {
  a:Actor|null;staff?:boolean;presentation?:boolean;official?:boolean;palace?:boolean;archive?:string;formation?:string;systemId?:string;worldId?:string;orbit?:string
}) {
  const db=pool(), base=palace ? '/jeu/ma-maison' : official ? '/carte' : staff ? '/regie/table-de-guerre' : '/jeu/table-de-guerre'
  if (staff && (!a || !await allowed(db,a,'régie'))) notFound()
  const back=palace ? warHref() : base+(presentation?'?vue=projection':'')
  if (archive !== undefined) {
    if (!/^[1-9]\d{0,8}$/.test(archive)) notFound()
    const cycle=Number(archive), chapter=await readCampaignChapter(db,cycle)
    if (!chapter) notFound()
    return <Page title={'Campagne du cycle '+cycle} kicker="Archives de la Table de guerre">
      <nav className="subnav"><a href={back}>Situation actuelle</a><a href={exercisePath}>Campagne d’exercice</a></nav>
      <Archives cycles={await publishedCampaigns(db)} base={base} palace={palace} projection={presentation} cycle={cycle}/>
      {palace?<WarReplay3D chapter={chapter} preferred={chapter.dispatches.find(d=>d.army===formation)?.army}/>:<CampaignReplay chapters={[chapter]}/>}
    </Page>
  }
  const operations=!!a && await warEnabled(db)
  const [data,cycle,member]=await Promise.all([warTable(db,a,staff,official || presentation || palace&&!operations),palace?latestCycle(db):null,palace&&a?activeMember(db,a.id):null])
  const world = data.worlds.find(w=>w.id===worldId)
  const region = world?.system ?? data.systems.find(s=>s.id===systemId)?.name ?? ''
  if(palace){
    const header=<>
      <section className="war-cycle-briefing">
        <div><small>SALLE DE GUERRE · {cycle?'CYCLE '+cycle.number:'INTERCYCLE'}</small><h1>Table de guerre</h1></div>
        <div><strong>{operations&&cycle?.trading?'Ordres ouverts':'Consultation'}</strong>
          <p>{cycle?cycle.state+' · Clôture '+new Intl.DateTimeFormat('fr-BE',{dateStyle:'long',timeStyle:'short',timeZone:'Europe/Brussels'}).format(cycle.ends):'Aucun cycle ouvert'}{!operations&&' · Opérations indisponibles.'}</p>
        </div>
      </section>
      <WarNavigation current="table"/>
    </>
    const annexes=<div className="war-registers">
      <Archives cycles={data.cycles} base={base} palace projection={false}/>
      <nav aria-label="Autour de la carte">
        <a href="/atlas">Atlas de l’Imperium</a><a href="/atlas/reseau">Portes du Ciel</a>
        <a href="/carte">Carte officielle</a><a href="/jeu/table-de-guerre?vue=projection">Projection publique</a>
        <a href="/jeu/guide-pilote-v3">Guide du cycle</a><a href="/jeu/chroniques-militaires">Livre des Gloires</a>
        {operations&&<a href="/jeu/armees">Conseil de guerre</a>}
        <a href="/jeu/illustrations-militaires">Illustrations militaires</a>
        <a href={exercisePath}>Campagne d’exercice</a><a href={manoeuvresPath}>Manœuvres des trois Maisons</a>
      </nav>
    </div>
    return <main className="wrap page war-desk" id="contenu">
      <WarTable {...data} commandBase={back} commandHouse={member?.house} commandHeader={header} annexes={annexes}
        initialOrbit={!!region && data.orbital && data.orbitalZones.some(z=>z.system===region) && orbit==='1' && !world}
        initialRegion={region} initialWorld={world?.id} publicView={!operations}/>
    </main>
  }
  return <Page title={official?'Carte stratégique de l’Imperium':'Table de guerre'} kicker={staff?'Atlas du greffe':official?'Atlas impérial · Carte officielle':presentation?'Projection publique':'Salle de guerre · État-major impérial'}>
    {official && <nav className="formation-entry" aria-label="Manœuvres"><a href={manoeuvresPath}>Voir les flottes et les légions en exercice <span aria-hidden="true">→</span></a></nav>}
    <WarTable {...data} initialOrbit={!!region && data.orbital && data.orbitalZones.some(z=>z.system===region) && orbit==='1' && !world} initialRegion={region} initialWorld={world?.id} publicView={official || presentation}/>
    <nav className="subnav" aria-label="Autour de la carte">{official ? <a href={a?warHref():"/connexion?suite=%2Fjeu%2Ftable-de-guerre"}>{a?"Salle de guerre de ma Maison":"Se connecter à la Table de guerre"}</a> : <a href="/carte">Carte officielle</a>}
      {!official && <><a href="/jeu/guide-pilote-v3">Guide du cycle</a><a href="/jeu/chroniques-militaires">Livre des Gloires et renseignement</a>{operations && <a href="/jeu/armees">Conseil de guerre</a>}<a href="/jeu/illustrations-militaires">Illustrations militaires</a><a href="/jeu/table-de-guerre?vue=projection">Projection publique</a></>}
      <a className={official?'navigation-fallback':undefined} href={exercisePath}>Exercice de Ronce</a><a href="/atlas">Atlas de l’Imperium</a><a href="/atlas/reseau">Portes du Ciel</a></nav>
    <Archives cycles={data.cycles} base={base} palace={palace} projection={presentation}/>
  </Page>
}

export async function FormationExercisePage({q}:{q:Record<string,string>}) {
  const phase=q.phase==='bilan'?'bilan':'deploiement'
  const {board,drill}=formationExercise(await warTable(pool(),null),phase)
  const unit=drill.units.find(u=>u.id===q.formation)
  const world=board.worlds.find(w=>w.id===(unit ? unit.kind==='legion'?unit.location:undefined : q.monde))
  const region=unit?.system??world?.system??systems.find(s=>s.id===q.systeme)?.name??''
  const house=unit?.houseId??drill.units.find(u=>u.houseId===q.maison)?.houseId??'valdrenn'
  return <Page title="Manœuvres des trois Maisons" kicker="Table de guerre · Exercice">
    <nav className="formation-entry" aria-label="Retour à la carte"><a href="/carte">← Carte officielle de l’Imperium</a></nav>
    <WarTable {...board} drill={drill} publicView initialHouse={house} initialRegion={region} initialWorld={world?.id}
      initialOrbit={unit?unit.kind==='flotte':!!region && !world && q.orbite==='1'}/>
    <details className="record"><summary>Commander le portrait d’une formation</summary><p>Depuis la fiche de votre légion ou de votre flotte, commandez une œuvre à un Artiste. Dès sa publication, son illustration et sa signature apparaissent sur la carte.</p><a href="/jeu/illustrations-militaires">Ouvrir mon atelier d’illustrations</a></details>
  </Page>
}
