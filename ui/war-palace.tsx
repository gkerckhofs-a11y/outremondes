import { randomUUID } from 'node:crypto'
import { activeMember, authority, available, houseAccount, latestCycle, titledWorlds } from '../lib/economy-ledger'
import { pool, rows, type Actor } from '../lib/db'
import { projectCosts } from '../lib/economy-rules'
import { warHref } from '../lib/palace-routes'
import { cohortsEnabled, warEnabled } from '../lib/war-command'
import { projectBlock } from '../lib/economy-orders'
import { orbitalCycle } from '../lib/war-orbit'
import { WarAtlas } from './war-atlas'
import { WarRoom } from './war'
import { OrbitalDesk } from './orbital'
import { Btn, Empty, Form, Page, Panel, type Search } from './shared'

async function Recruitment({ a }: { a: Actor }) {
  const db = pool(), member = await activeMember(db,a.id), cycle = await latestCycle(db)
  const rights = member && await authority(db,a,member.house)
  if (!member || !cycle || !rights?.read) return <Panel title="Recrutement"><Empty>Pour recruter, il faut un cycle en cours et un mandat de votre Maison.</Empty></Panel>
  const house=member.house, n=cycle.number, owner=houseAccount(house)
  const worlds=(await titledWorlds(db)).filter(w=>w.holder===house && w.controller===house)
  const credits=await available(db,owner,'C')
  const [cohorts,orbital,projects]=await Promise.all([
    cohortsEnabled(db,n),orbitalCycle(db,n),rows(db,`SELECT p.*,f.name FROM eco_projects p JOIN fiefs f ON f.id=p.fief
      WHERE p.house=$1 AND p.cycle=$2 AND p.task IN ('légion','escadre') ORDER BY f.name,p.created_at`,[house,n]),
  ])
  const options=[]
  if (rights.manage && cycle.trading) for (const w of worlds) {
    for(const task of ['légion','escadre'] as const){
      const reason=(task==='légion'?cohorts:orbital) && await projectBlock(db,house,w.id,n,task,task)
      if(reason==='')options.push({w,task})
    }
  }
  return <Panel title="Recrutement et renforts">
    <p>Cycle {n} · Trésorerie mobilisable {credits} C. Un projet validé à la clôture entre en service au cycle {n+1}.</p>
    {options.map(({w,task})=>{
      const cost=projectCosts[task],label=task==='légion'?'Recruter une cohorte':'Construire une escadre'
      return <details className="record" key={w.id+task}><summary>{label} · {w.name}</summary>
        <p>Coût {cost.C} C et {cost.A} A · Entretien de référence 1 C et 1 V par cycle.</p>
        <p>Solde prévu si ce projet est financé · {credits-cost.C} C.</p>
        <a href={warHref()+'&monde='+encodeURIComponent(w.id)}>Situer ce fief sur la Table de guerre</a>
        <Form action="économie" back={warHref('recrutement')} values={{operation:'projet',cycle:n,fief:w.id,id:randomUUID(),modèle:task+'/'+task}}>
          <Btn>Inscrire le projet</Btn>
        </Form>
      </details>
    })}
    {!options.length && <Empty>Vos mandats et vos installations ne permettent aucun recrutement pour le moment.</Empty>}
    {projects.length>0&&<h3>Projets militaires du cycle</h3>}
    {projects.map(p=><article key={p.id}><p>{p.name} · {p.task} · {p.state}{p.reason && ' · '+p.reason}</p>
      {rights.manage && cycle.trading && p.state==='préparé' && <Form action="économie" back={warHref('recrutement')} values={{operation:'retirer-projet',cycle:n,id:p.id,fief:p.fief}}><Btn quiet>Retirer le projet</Btn></Form>}
    </article>)}
  </Panel>
}

export async function WarPalace({a,q}:{a:Actor;q:Search}) {
  const db=pool(), enabled=await warEnabled(db), cycle=await latestCycle(db)
  const room=q.salon||'table'
  if(room!=='table'&&!enabled)return <Page title="Salle de guerre"><Panel><Empty>Les opérations militaires ne sont pas ouvertes pour cette campagne.</Empty><a href={warHref()}>Consulter la Table de guerre</a></Panel></Page>
  if(room==='table')return <WarAtlas a={a} palace archive={q.cycle} formation={q.formation} systemId={q.systeme} worldId={q.monde} orbit={q.orbite}/>
  if(room==='recrutement')return <Page title="Recrutement militaire"><Recruitment a={a}/></Page>
  if(['ordres','logistique','etat-major'].includes(room)&&cycle&&await orbitalCycle(db,cycle.number))return <Page title={room==='ordres'?'Ordres du cycle':room==='logistique'?'Logistique et entretien':'État-major'}><p className="notice">Cycle {cycle.number} · {cycle.state} · {room==='ordres'?'Ordres terrestres, orbitaux et embarquements.':room==='logistique'?'Entretien, dépôts et passages des Passeurs.':'Identités des formations et nominations.'}</p>{room==='logistique'&&<p><a href="/jeu/alliances-militaires">Traités d’assistance militaire</a> · <a href="/jeu/intendance">Dépôts et ravitaillement</a></p>}<WarRoom a={a} section={room} back={warHref(room)} embedded/><OrbitalDesk a={a} withinPalace focus={q.formation} section={room} embedded/></Page>
  return <WarRoom a={a} section={room} back={warHref(room)}/>
}
