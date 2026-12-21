import { Form, Btn, LinkBtn } from './shared'
import type { TravelMapState } from '../lib/civil-travel'
import { randomUUID } from 'node:crypto'
import { TravelProgress } from './travel-progress'
import { TravelDestination } from './travel-destination'

const path='/jeu/voyages'
const list=(monde?:string,billet?:string)=>path+'?'+new URLSearchParams({vue:'liste',...(monde?{monde}:{}),...(billet?{billet}:{})})
const date=(v:string|null)=>v?new Date(v).toLocaleString('fr-BE',{timeZone:'Europe/Brussels',dateStyle:'short',timeStyle:'short'}):''
const credits=(n:number)=>n+' crédit'+(n===1?'':'s')
const duration=(n:number)=>n>=60?Math.floor(n/60)+' h'+(n%60?' '+n%60+' min':''):n+' min'
type Ticket=TravelMapState['quotes'][number]

function TicketCard({travel,j,active=false}:{travel:TravelMapState;j:Ticket;active?:boolean}){
  const state=j.state==='devis'?(j.canConfirm?'Devis à confirmer':'Devis indisponible'):j.state==='arrivé'?'Arrivée enregistrée':j.state==='annulé'?'Annulé':'Voyage en cours'
  return <article className="travel-list-ticket">
    <strong>{state}</strong>
    <h3>{j.originName} → {j.destinationName}</h3>
    <p>{credits(j.fare)} · {duration(j.minutes)} · {j.payer}</p>
    <p className="travel-list-meta">{j.routeLabels.join(' → ')}</p>
    {active&&<>
      <p>Arrivée prévue · {date(j.arriveAt)}</p>
      {j.departedAt&&j.arriveAt&&<TravelProgress departedAt={j.departedAt} arriveAt={j.arriveAt} serverNow={travel.serverNow}/>}
      {j.readyToArrive&&<p>L’heure d’arrivée est atteinte. Consultez les éventuels incidents.</p>}
      <Form action="voyage-civil" back={list()} values={{cycle:travel.cycle,id:j.id,operation:'actualiser'}}><Btn>Actualiser le suivi</Btn></Form>
    </>}
    {j.canConfirm&&<>
      <p>Valable jusqu’au {date(j.quoteExpiresAt)}. Les crédits sont réservés au départ et réglés à l’arrivée.</p>
      <Form action="voyage-civil" back={list()} values={{cycle:travel.cycle,id:j.id,operation:'confirmer'}}>
        {travel.corsairs&&j.route.length>1&&<>
          {travel.sales?<><label>Protection · Hors contrats corsaires<select name="protection" defaultValue="1">{j.protections.map((name,i)=><option key={i} value={i}>{name}</option>)}</select></label><input type="hidden" name="corsaires" value="chambre"/><p>Risque de capture · Nom et Maison révélés aux enchères (24 h, prolongation maximale de 30 min). Garde possible pendant 72 h supplémentaires. Seules les missives et votre rachat restent accessibles.</p></>:<label className="travel-list-consent"><input type="checkbox" name="corsaires" value="oui"/> Accepter une éventuelle scène corsaire facultative (48 h maximum, retrait possible).</label>}
          <a href="/jeu/corsaires">Conditions des scènes corsaires</a>
        </>}
        <Btn>Confirmer et partir</Btn>
      </Form>
    </>}
    {j.canCancel&&<Form action="voyage-civil" back={list()} values={{cycle:travel.cycle,id:j.id,operation:'annuler'}}>
      {active&&<p>L’annulation avant l’arrivée restitue la réserve, sous réserve d’un incident en cours.</p>}
      <Btn quiet>{active?'Annuler le voyage':'Annuler le devis'}</Btn>
    </Form>}
    {j.settledAt&&<p className="travel-list-meta">Enregistré le {date(j.settledAt)}</p>}
  </article>
}

// Native forms use the same authenticated server action as the 3D planner.
export function TravelFallback({travel,selected,billet,fallback=false}:{travel:TravelMapState;selected?:string;billet?:string;fallback?:boolean}) {
  const target=travel.worlds.find(w=>w.id===selected)
  const quotes=travel.quotes.filter(q=>q.canConfirm||q.canCancel).sort((a,b)=>Number(b.id===billet)-Number(a.id===billet))
  const archived=[...travel.history,...travel.quotes.filter(q=>!q.canConfirm&&!q.canCancel)]
  const worlds=travel.worlds.filter(w=>w.id!==travel.origin?.id).sort((a,b)=>a.system.localeCompare(b.system,'fr')||a.name.localeCompare(b.name,'fr')).map(w=>({id:w.id,name:w.name,system:w.system,unserved:!!travel.origin&&!w.routes.length}))
  return <div className={'travel-list'+(fallback?' travel-list-fallback wrap page':'')}>
    {fallback&&<><h1>Voyager</h1><p>La projection 3D est indisponible. Vous pouvez voyager depuis ce registre.</p></>}
    <section className="travel-list-position" aria-label="Ma position">
      {travel.current?<TicketCard travel={travel} j={travel.current} active/>:travel.origin?<><h2>Je suis sur la planète {travel.origin.name}</h2><p>{travel.origin.system} · <a href="/jeu/ma-planete">Ma planète</a></p>{travel.canSurvey&&<LinkBtn href="/jeu/exploration" quiet>Explorer ce monde</LinkBtn>}</>:<><h2>Choisir mon premier monde</h2><p>Votre premier monde fixe votre position de départ.</p></>}
      {!travel.current&&travel.expeditionActive?<p>Terminez votre expédition avant de voyager.</p>:!travel.current&&!travel.enabled?<p>Les réservations sont fermées pour ce cycle.</p>:!travel.current&&!travel.canBook?<p>Aucun départ disponible depuis votre position actuelle.</p>:null}
    </section>
    {quotes.length>0&&<section className="travel-list-panel" aria-label="Mes devis"><h2>Mes devis</h2>{quotes.map(q=><TicketCard travel={travel} j={q} key={q.id}/>)}</section>}
    {travel.canBook&&!travel.current&&<section className="travel-list-panel" aria-label="Choisir une destination">
      <h2>{travel.origin?'Où souhaitez-vous aller ?':'Où commence votre histoire ?'}</h2>
      <form action={path} method="get" className="form"><input type="hidden" name="vue" value="liste"/><TravelDestination key={target?.id??''} worlds={worlds} initial={target?.id===travel.origin?.id?'':target?.id??''} label={travel.origin?'Destination':'Premier monde'}/><Btn>{travel.origin?'Voir les itinéraires':'Voir le monde'}</Btn></form>
      {target&&target.id!==travel.origin?.id&&<div className="travel-list-target">
        <h3>{target.name} <small>{target.system}</small></h3><a href={'/atlas/'+encodeURIComponent(target.id)}>Découvrir ce monde</a>
        {!travel.origin?<><p>Ce choix est définitif. Les prochains déplacements nécessiteront un voyage.</p><Form action="voyage-civil" back={list()} values={{cycle:travel.cycle,monde:target.id,operation:'se-localiser'}}><Btn>Établir ma position</Btn></Form></>:target.routes.length===0?<p>Aucune liaison civile accessible.</p>:<>
          {target.routes.map(r=>{
            const eligible=travel.finance.filter(p=>Number(p.available)>=r.fare),id=randomUUID()
            return <article className="travel-list-route" key={r.systems.map(s=>s.id).join(',')}>
              <strong>{credits(r.fare)} · {duration(r.minutes)}</strong>
              <p>{r.kind==='local'?'Liaison locale':'Portes du Ciel'} · {r.systems.map(s=>s.name).join(' → ')}</p>
              {eligible.length?<Form action="voyage-civil" back={list(undefined,id)} values={{cycle:travel.cycle,id,operation:'préparer',destination:target.id,itineraire:r.systems.map(s=>s.id).join(',')}}><label>Compte de paiement<select name="compte" required>{eligible.map(p=><option key={p.id} value={p.id}>{p.name} · {p.available} C</option>)}</select></label><Btn>Préparer le devis</Btn></Form>:<p>Aucun compte habilité ne couvre ce tarif.</p>}
            </article>
          })}
          <p>Le devis est gratuit. Le départ exige votre confirmation.</p>
        </>}
      </div>}
    </section>}
    <details className="travel-list-panel"><summary>Historique des voyages ({archived.length})</summary>{archived.length?archived.map(j=><TicketCard travel={travel} j={j} key={j.id}/>):<p>Aucun voyage enregistré.</p>}</details>
    <nav className="travel-list-links" aria-label="Autres options de voyage">
      {!fallback&&<LinkBtn href={path+'?vue=atlas'+(target?'&monde='+encodeURIComponent(target.id):'')} quiet>Carte 3D</LinkBtn>}
      {fallback&&<LinkBtn href={list(selected,billet)} quiet>Ouvrir le registre</LinkBtn>}
      <LinkBtn href="/jeu/voyages?vue=passeurs" quiet>Bureau des Passeurs</LinkBtn>
      {(travel.corsairs||travel.corsairHistory)&&<LinkBtn href="/jeu/corsaires" quiet>Incidents</LinkBtn>}
      <LinkBtn href="/jeu" quiet>Retour à l’accueil</LinkBtn>
    </nav>
  </div>
}
