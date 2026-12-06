import { notFound } from 'next/navigation'
import { publicWorlds } from '../lib/atlas'
import { campaignExercise, exerciseLegion, exerciseTitle } from '../lib/campaign-exercise'
import { publishedCampaigns, readCampaignChapter } from '../lib/campaign-replay'
import { allowed, pool, type Actor } from '../lib/db'
import { warTable } from '../lib/war-table'
import { CampaignReplay } from './campaign-replay'
import { Page } from './shared'
import { WarTable } from './war-table'

const exercisePath='/decouvrir/campagne-de-ronce'

function Archives({cycles,base,projection,cycle}:{cycles:number[];base:string;projection:boolean;cycle?:number}) {
  if (!cycles.length) return null
  return <form className="campaign-choose" method="get" action={base}>
    {projection && <input type="hidden" name="vue" value="projection"/>}
    <label>Archives de campagne <select aria-label="Archives de campagne" name="cycle" defaultValue={cycle ?? ''} required>
      <option value="" disabled>Choisir un cycle publié</option>{cycles.map(n=><option value={n} key={n}>Cycle {n}</option>)}
    </select></label><button className="btn">Relire le cycle</button>
  </form>
}

export async function CampaignExercisePage() {
  const art=new Set((await publicWorlds(pool())).filter(w=>w.art).map(w=>w.id))
  return <Page title={exerciseTitle} kicker="Campagne fictive · système de Meros">
    <nav className="subnav"><a href="/jeu/table-de-guerre">Table de guerre</a><a href="/atlas/systemes/meros">Atlas de Meros</a></nav>
    <p>Depuis Ilyne, la Maison Valdrenn envoie la Légion des Verrières prendre Ronce, un fief d’Ordan. À Sélas, une seconde garnison d’Ordan tient encore position.</p>
    <CampaignReplay chapters={campaignExercise(art)} preferredArmy={exerciseLegion}/>
  </Page>
}

export async function WarAtlas({a,staff=false,presentation=false,archive}:{a:Actor;staff?:boolean;presentation?:boolean;archive?:string}) {
  const db=pool(), base=staff ? '/regie/table-de-guerre' : '/jeu/table-de-guerre'
  if (staff && !await allowed(db,a,'régie')) notFound()
  const back=base+(presentation?'?vue=projection':'')
  if (archive !== undefined) {
    if (!/^[1-9]\d{0,8}$/.test(archive)) notFound()
    const cycle=Number(archive), chapter=await readCampaignChapter(db,cycle)
    if (!chapter) notFound()
    return <Page title={'Campagne du cycle '+cycle} kicker="Archives de la Table de guerre">
      <nav className="subnav"><a href={back}>Situation actuelle</a><a href={exercisePath}>Campagne d’exercice</a></nav>
      <Archives cycles={await publishedCampaigns(db)} base={base} projection={presentation} cycle={cycle}/>
      <CampaignReplay chapters={[chapter]}/>
    </Page>
  }
  const data=await warTable(db,a,staff,presentation)
  return <Page title="Table de guerre" kicker={staff?'Atlas du greffe':presentation?'Projection publique':'Atlas impérial'}>
    <nav className="subnav"><a href="/jeu/guide-pilote-v3">Guide du pilote</a><a href={exercisePath}>Campagne d’exercice · La campagne de Ronce</a><a href="/jeu/chroniques-militaires">Livre des Gloires et renseignement</a><a href="/jeu/armees">Conseil de guerre</a><a href="/jeu/table-de-guerre?vue=projection">Projection publique</a><a href="/atlas/reseau">Portes du Ciel</a></nav>
    <Archives cycles={data.cycles} base={base} projection={presentation}/>
    <WarTable {...data}/>
  </Page>
}
