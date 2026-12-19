import {randomUUID} from 'node:crypto'
import {one,rows,pool} from '../lib/db'
import {individualModule} from '../lib/individual-modules'
import {Btn,Form,Input,Select,type R} from './shared'
const back='/regie/ateliers'
export async function Watch({people,worlds}:{people:R[];worlds:R[]}){
 const db=pool(),active=await individualModule(db,'santé')
 if(!active)return <p>La veille nécessite un cycle ouvert avec le module Santé.</p>
 const {cycle}=active
 const enabled=!!await one(db,'SELECT 1 FROM college_watch WHERE cycle=$1 AND enabled',[cycle])
 const fleets=await rows(db,'SELECT g.id,h.name FROM war_groups g JOIN houses h ON h.id=g.house WHERE g.orbital AND g.orbit IS NOT NULL ORDER BY h.name')
 const measures=await rows(db,'SELECT * FROM college_orders WHERE cycle=$1 AND released IS NULL AND expires>now()',[cycle])
 return <details><summary>Veille sanitaire · cycle {cycle} · scènes {enabled?'ouvertes':'suspendues'}</summary>
 <img loading="lazy" src="/art/secours/blocus.webp" alt="Blocus sanitaire en orbite" style={{width:"100%",borderRadius:12}}/><p>Une proposition facultative au maximum par monde et par cycle. Les mesures de quarantaine sont indépendantes de cette option.</p>
 <Form action="santé" back={back} values={{operation:'veille-mode',cycle,actif:enabled?'non':'oui'}}><Btn>{enabled?'Suspendre les propositions':'Activer les propositions automatiques'}</Btn></Form>
 <p>Le contrôle retient les personnages ayant accepté une scène sanitaire automatique encore active. Une quarantaine partielle suspend les départs civils et les nouvelles explorations. Une quarantaine totale suspend aussi le fret. Les trajets déjà partis peuvent arriver.</p>
 {['Planète','Flottille'].map((kind,i)=><details key={kind}><summary>Ordonner une mesure · {kind}</summary>
 <Form action="santé" back={back} values={{id:randomUUID(),operation:'veille-ordonner',cycle}}>
 <Select name="cible" label={kind} items={i?fleets.map(f=>[f.id,f.name+' · '+f.id]):worlds.map(w=>[w.id,w.name])} required/>
 <Select name="portee" label="Mesure" items={i?['orbite']:['contrôle','partielle','totale']} required/>
 <Input name="heures" type="number" label="Durée en heures (1 à 48)" required/>
 <Input name="motif" label="Motif public sans identité de patient" required max={240}/><Btn>Appliquer la mesure</Btn></Form></details>)}
 {measures.map(m=><article key={m.id}><h3>{worlds.find(w=>w.id===m.world)?.name??m.fleet} · {m.scope}</h3>
 <p>{m.reason} · jusqu’au {new Date(m.expires).toLocaleString('fr-BE',{timeZone:'Europe/Brussels'})}</p>
 {m.world&&<Form action="santé" back={back} values={{id:m.id,operation:'veille-passe',cycle}}>
 <Select name="personne" label="Bénéficiaire du sauf-conduit" items={people.map(p=>[p.id,p.name])} required/><Btn>Délivrer pour la durée de la mesure</Btn></Form>}
 <Form action="santé" back={back} values={{id:m.id,operation:'veille-lever',cycle}}><Btn>Lever la mesure</Btn></Form></article>)}
 </details>
}