import { Form, Btn, LinkBtn } from './shared'
import type { TravelMapState } from '../lib/civil-travel'
import { randomUUID } from 'node:crypto'
import type { ObservatoryData } from '../lib/observatoire'

const path='/jeu/voyages'
// The accessible textual fallback is displayed only when the 3D projection fails.
export function TravelFallback({travel,selected,data}:{travel:TravelMapState;selected?:string;data?:ObservatoryData}) {
  const target=travel.worlds.find(w=>w.id===selected)
  const names=new Map(data?.atlas.flatMap(s=>s.bodies.map(w=>[w.id,w.name] as const))??[])
  return <div className="wrap page">
    <h1>Voyages civils</h1>
    <p>La projection 3D est indisponible sur cet appareil. Vous pouvez utiliser les commandes accessibles du registre.</p>
    <p>{travel.current?'En route vers '+travel.current.destinationName:travel.origin?travel.origin.name+' · '+travel.origin.system:'Position initiale à définir'}</p>
    {travel.current&&<><p>Arrivée prévue : {new Date(travel.current.arriveAt!).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})}</p>
      <Form action="voyage-civil" back={path} values={{cycle:travel.cycle,id:travel.current.id,operation:'actualiser'}}><Btn>Actualiser le suivi</Btn></Form>
      {travel.current.canCancel&&<Form action="voyage-civil" back={path} values={{cycle:travel.cycle,id:travel.current.id,operation:'annuler'}}><Btn quiet>Annuler le voyage</Btn></Form>}</>}
    {travel.canBook&&!travel.current&&<form action={path} method="get" className="form"><label>Monde<select name="monde" defaultValue={selected??''} required><option value="">Choisir</option>{travel.worlds.filter(w=>w.id!==travel.origin?.id).map(w=><option key={w.id} value={w.id}>{names.get(w.id)??w.id}</option>)}</select></label><Btn>Consulter</Btn></form>}
    {travel.canBook&&!travel.origin&&target&&<Form action="voyage-civil" back={path} values={{cycle:travel.cycle,monde:target.id,operation:'se-localiser'}}><Btn>Confirmer mon premier monde</Btn></Form>}
    {travel.canBook&&travel.origin&&target?.routes.map(r=><Form key={r.systems.map(s=>s.id).join(',')} action="voyage-civil" back={path+'?monde='+encodeURIComponent(target.id)} values={{cycle:travel.cycle,id:randomUUID(),operation:'préparer',destination:target.id,itineraire:r.systems.map(s=>s.id).join(',')}}><p>{r.systems.map(s=>s.name).join(' → ')} · {r.minutes} min · {r.fare} C</p><label>Compte<select name="compte" required>{travel.finance.filter(p=>Number(p.available)>=r.fare).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><Btn>Préparer le devis</Btn></Form>)}
    {travel.quotes.filter(q=>q.canConfirm).map(q=><Form key={q.id} action="voyage-civil" back={path} values={{cycle:travel.cycle,id:q.id,operation:'confirmer'}}><p>{q.originName} → {q.destinationName} · {q.fare} C · {q.minutes} min</p>{travel.corsairs&&q.route.length>1&&(travel.sales?<label>Protection · Hors contrats corsaires<select name="protection" defaultValue="1">{q.protections.map((name,i)=><option key={i} value={i}>{name}</option>)}</select><input type="hidden" name="corsaires" value="chambre"/>Risque de capture · Nom et Maison révélés aux enchères (24 h, prolongation maximale de 30 min). Garde possible pendant 72 h supplémentaires. Seules les missives et votre rachat restent accessibles.</label>:<label><input type="checkbox" name="corsaires" value="oui"/> Accepter une éventuelle scène corsaire facultative</label>)}<Btn>Confirmer le départ</Btn></Form>)}
    <div className="actions"><LinkBtn href="/personnage?onglet=nexus">Mon Nexus</LinkBtn><LinkBtn href="/jeu/voyages?vue=passeurs" quiet>Bureau des Passeurs</LinkBtn></div>
  </div>
}
