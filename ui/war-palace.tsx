import { randomUUID } from 'node:crypto'
import { redirect } from 'next/navigation'
import { activeMember, authority, available, houseAccount, latestCycle, titledWorlds } from '../lib/economy-ledger'
import { pool, rows, type Actor } from '../lib/db'
import { projectCosts } from '../lib/economy-rules'
import { warHref, warRooms } from '../lib/palace-routes'
import { cohortsEnabled, isLord, warEnabled } from '../lib/war-command'
import { projectBlock, recruitmentSlot } from '../lib/economy-orders'
import { orbitalCycle } from '../lib/war-orbit'
import { WarOfficePage } from './war-deck'
import { WarAtlas } from './war-atlas'
import { WarRoom } from './war'
import { OrbitalDesk } from './orbital'
import { Btn, Empty, Form, Panel, type Search } from './shared'

async function Recruitment({ a }: { a: Actor }) {
  const db = pool(), member = await activeMember(db,a.id), cycle = await latestCycle(db)
  const rights = member && await authority(db,a,member.house)
  if (!member || !cycle || !rights?.read) return <Panel title="Recrutement"><Empty>Seul le titulaire de la Maison peut engager une cohorte ou une escadre. La consultation des projets nécessite un cycle en cours et un droit de lecture des comptes.</Empty></Panel>
  const house=member.house, n=cycle.number, owner=houseAccount(house)
  const worlds=(await titledWorlds(db)).filter(w=>w.holder===house && w.controller===house)
  const credits=await available(db,owner,'C')
  const [cohorts,orbital,projects]=await Promise.all([
    cohortsEnabled(db,n),orbitalCycle(db,n),rows(db,`SELECT p.*,f.name FROM eco_projects p JOIN fiefs f ON f.id=p.fief
      WHERE p.house=$1 AND p.cycle=$2 AND p.task IN ('légion','escadre') ORDER BY f.name,p.created_at`,[house,n]),
  ])
  const titular=await isLord(db,member)
  return <Panel title="Recrutement et renforts">
    <p>Cycle {n} · Trésorerie mobilisable {credits} C. Un projet validé à la clôture entre en service au cycle {n+1}.</p>
    <p>La première unité crée la formation. Les suivantes renforcent celle de votre Maison déjà sur place et conservent son identité.</p>
    <p>Une fois la formation en service, ouvrez sa fiche à <a href={warHref('etat-major')}>l’État-major</a> pour la nommer et commander son illustration.</p>
    {!titular&&<p>Seul le titulaire de la Maison peut inscrire une cohorte ou une escadre. Vous consultez les projets du cycle.</p>}
    {!cycle.trading&&<p>Les inscriptions sont fermées pour ce cycle.</p>}
    {titular&&cycle.trading&&await Promise.all((['légion','escadre'] as const).map(async task=>{
      const land=task==='légion'
      const enabled=land?cohorts:orbital
      return <section key={task}>
        <h3>{land?'Armée terrestre · Légion':'Flotte orbitale · Flottille'}</h3>
        <p>{land?'Une légion regroupe des cohortes dans un même fief.':'Chaque escadre est construite dans un chantier naval actif et rejoint l’orbite du système.'}</p>
        {!enabled?<Empty>{land?'Les cohortes sont désactivées pour ce cycle.':'Les opérations orbitales sont désactivées pour ce cycle.'}</Empty>:
          !worlds.length?<Empty>Votre Maison doit détenir et contrôler un fief.</Empty>:
          await Promise.all(worlds.map(async w=>{
            const reason=await projectBlock(db,house,w.id,n,task,task)
            if(reason||!await recruitmentSlot(db,w.id,n,task))return <p key={w.id}><strong>{w.name}</strong> · {reason||'Le plafond de recrutement de ce fief est atteint.'}</p>
            const cost=projectCosts[task],label=task==='légion'?'Recruter une cohorte':'Construire une escadre'
            return <details className="record" key={w.id+task}><summary>{label} · {w.name}</summary>
              <p>Coût {cost.C} C et {cost.A} A · Entretien de référence 1 C et 1 V par cycle.</p>
              <p>Solde prévu si ce projet est financé · {credits-cost.C} C.</p>
              <a href={warHref()+'&monde='+encodeURIComponent(w.id)}>Situer ce fief sur la Table de guerre</a>
              <Form action="économie" back={warHref('recrutement')} values={{operation:'projet',cycle:n,fief:w.id,id:randomUUID(),modèle:task+'/'+task}}>
                <Btn>Inscrire le projet</Btn>
              </Form>
            </details>
          }))}
      </section>
    }))}
    {projects.length>0&&<h3>Projets militaires du cycle</h3>}
    {projects.map(p=><article key={p.id}><p>{p.name} · {p.task} · {p.state}{p.reason && ' · '+p.reason}</p>
      {rights.manage && cycle.trading && p.state==='préparé' && <Form action="économie" back={warHref('recrutement')} values={{operation:'retirer-projet',cycle:n,id:p.id,fief:p.fief}}><Btn quiet>Retirer le projet</Btn></Form>}
    </article>)}
  </Panel>
}

export async function WarPalace({a,q}:{a:Actor;q:Search}) {
  const room = warRooms.find(([id]) => id === q.salon)?.[0] ?? 'table'
  if (room === 'renseignement') redirect(warHref(room))
  if (room === 'table') return <WarAtlas a={a} palace archive={q.cycle} formation={q.formation} systemId={q.systeme} worldId={q.monde} orbit={q.orbite}/>
  const db = pool()
  const [enabled, cycle] = await Promise.all([warEnabled(db), latestCycle(db)])
  const orbital = enabled && cycle && ['ordres','logistique','etat-major'].includes(room)
    && await orbitalCycle(db,cycle.number)
  return <WarOfficePage current={room} cycle={cycle} operations={enabled}>
    {!enabled ? <Panel><Empty>Les opérations militaires ne sont pas ouvertes pour cette campagne.</Empty>
      <a href={warHref()}>Consulter la Table de guerre</a></Panel>
    : room === 'recrutement' ? <Recruitment a={a}/> : <>
      {room === 'logistique' && <nav className="war-switchboard" aria-label="Ravitaillement">
        <a href="/jeu/alliances-militaires">Traités d’assistance militaire</a>
        <a href="/jeu/intendance">Dépôts et ravitaillement</a>
      </nav>}
      <WarRoom a={a} section={room} back={warHref(room)} embedded/>
      {orbital && <OrbitalDesk a={a} withinPalace focus={q.formation} section={room} embedded/>}
    </>}
  </WarOfficePage>
}
