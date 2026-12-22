import { randomUUID } from 'node:crypto'
import { redirect } from 'next/navigation'
import { activeMember, authority, available, houseAccount, latestCycle, titledWorlds } from '../lib/economy-ledger'
import { pool, rows, type Actor } from '../lib/db'
import { projectCosts } from '../lib/economy-rules'
import { candidatesForCommand,recruitmentSite } from '../lib/war-recruitment'
import { FormationPurchase } from './formation-purchase'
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
    cohortsEnabled(db,n),orbitalCycle(db,n),rows(db,`SELECT p.*,f.name,coalesce(r.name,g.display_name,CASE WHEN u.target IS NOT NULL THEN CASE WHEN p.task='légion' THEN 'Garnison de '||f.name ELSE 'Flottille de '||f.system_name END END) formation,u.target FROM eco_projects p JOIN fiefs f ON f.id=p.fief
      LEFT JOIN war_recruitment_units u ON u.project=p.id LEFT JOIN war_recruitments r ON r.project=u.identity_project
      LEFT JOIN war_groups g ON g.id=u.target
      WHERE p.house=$1 AND p.cycle=$2 AND p.task IN ('légion','escadre') ORDER BY f.name,p.created_at`,[house,n]),
  ])
  const titular=await isLord(db,member)
  const officers=titular?await candidatesForCommand(db,house):[]
  return <Panel title="Recrutement et renforts">
    <p>Cycle {n} · Trésorerie mobilisable {credits} C. Un projet validé à la clôture entre en service au cycle {n+1}.</p>
    <p>Choisissez un fief pour créer une formation ou renforcer celle qui y stationne. Les renforts conservent son nom, son portrait et son commandement.</p>
    <p>Après livraison, vous pourrez modifier la fiche et commander son illustration à un artiste depuis <a href={warHref('etat-major')}>l’État-major</a>.</p>
    {!titular&&<p>Seul le titulaire de la Maison peut inscrire une cohorte ou une escadre. Vous consultez les projets du cycle.</p>}
    {!cycle.trading&&<p>Les inscriptions sont fermées pour ce cycle.</p>}
    {titular&&cycle.trading&&await Promise.all((['légion','escadre'] as const).map(async task=>{
      const land=task==='légion'
      const enabled=land?cohorts:orbital
      return <section key={task}>
        <h3>{land?'Armée terrestre · Légion':'Flotte orbitale · Flottille'}</h3>
        <p>{land?'Lever une légion inclut sa première cohorte. Dès sa mise en service, vous pouvez acheter jusqu’à deux cohortes supplémentaires.':'Chaque escadre est construite dans un chantier naval actif et rejoint l’orbite du système.'}</p>
        {!enabled?<Empty>{land?'Les cohortes sont désactivées pour ce cycle.':'Les opérations orbitales sont désactivées pour ce cycle.'}</Empty>:
          !worlds.length?<Empty>Votre Maison doit détenir et contrôler un fief.</Empty>:
          await Promise.all(worlds.map(async w=>{
            const anchor='recrutement-'+(land?'':'orbite-')+w.id
            const site=await recruitmentSite(db,house,n,w.id,task)
            const free=await recruitmentSlot(db,w.id,n,task)
            const reason=site.existing&&!site.target?'Formation en préparation. Attendez sa mise en service.':
              site.remaining<=0?'Effectif complet (3/3, projets inclus).':!free?'Plafond de recrutement atteint pour ce cycle.':
              await projectBlock(db,house,w.id,n,task,task)
            if(reason||!free)return <p key={w.id} id={anchor}><strong>{w.name}{site.existing?' · '+site.name:''}</strong> · {reason}</p>
            const cost=projectCosts[task]
            const label=land?(site.target?'Acheter des cohortes':'Lever une légion'):(site.target?'Ajouter des escadres':'Constituer une flotte')
            return <details className="record" key={w.id+task} id={anchor}>
              <summary>{label} · {site.target&&site.name+' ('+site.size+'/3) · '}{w.name}
                <span className="recruit-price">{cost.C} C · {cost.A} A{site.target||!land?' / unité':''}</span>
              </summary>
              <a href={warHref()+'&monde='+encodeURIComponent(w.id)}>Situer ce fief sur la Table de guerre</a>
              {site.target&&<p>Renfort affecté à {site.name}. Si la formation quitte sa position avant la clôture, le projet sera annulé sans frais.</p>}
              <Form action="économie" multipart={!site.target} back={warHref('recrutement')+'#projets-militaires'}
                values={{operation:'projet',cycle:n,fief:w.id,id:randomUUID(),modèle:task+'/'+task,formation:site.target?'renforcer':'creer',cible:site.target??''}}>
                <FormationPurchase land={land} house={house} limit={Math.min(free.free,site.remaining)} size={site.size} pending={site.pending}
                  reinforce={!!site.target} officers={officers} credits={credits} alloys={await available(db,owner,'A',w.id)}/>
                <Btn>{label}</Btn>
              </Form>
            </details>
          }))}
      </section>
    }))}
    {projects.length>0&&<h3 id="projets-militaires">Projets militaires du cycle</h3>}
    {projects.map(p=><article key={p.id}><p>{p.name} · {p.task==='légion'?(p.target?'Cohorte':'Légion'):'Escadre'}{p.formation&&' · '+p.formation} · {p.state}{p.reason && ' · '+p.reason}</p>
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
      <WarRoom a={a} focus={q.formation} candidate={q.candidat} section={room} back={warHref(room)} embedded/>
      {orbital && <OrbitalDesk a={a} withinPalace candidate={q.candidat} focus={q.formation} section={room} embedded/>}
    </>}
  </WarOfficePage>
}
