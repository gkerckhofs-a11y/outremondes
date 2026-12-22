import {DiscoverTabs} from "./tab-tour"
import {guidePath,guideJourney} from '../lib/player-guide'
import {characterHref} from '../lib/character-routes'
import {Form} from './shared'

export function Preceptor({marks,person,pilot,expanded=false,independent=false}:{marks:string[];person:string;pilot:boolean;expanded?:boolean;independent?:boolean}){
 const stages=guideJourney(pilot,independent)
 const journey=stages.flatMap(stage=>stage.journey)
 const currentStage=stages.find(stage=>stage.journey.some(step=>!marks.includes(step[0])))
 const next=journey.find(s=>!marks.includes(s[0]))
 const count=journey.filter(s=>marks.includes(s[0])).length
 const paused=marks.includes('pause')
 const back=(expanded?guidePath:'/jeu')+'#precepteur'
 function control(mark:string,text:string){
   return <Form action="precepteur" back={back} className="guide-mark" values={{personnage:person,repere:mark,operation:marks.includes(mark)?'retirer':'cocher'}}>
     <button type="submit">{text}</button>
   </Form>
 }
 if(!expanded&&(paused||!next))return <p id="precepteur"><a href={guidePath+'#precepteur'}>{next?'Reprendre le tutoriel':'Revoir le tutoriel'} · {count}/{journey.length}</a></p>
 return <section className="panel nexus-mentor" id="precepteur" aria-labelledby="mentor-heading">
   <div className="mentor-title"><h2 id="mentor-heading">Le Précepteur impérial <small>(tutoriel)</small></h2><span>{count} / {journey.length}</span></div>
   <p className="mentor-stage">{currentStage?.label??'En autonomie'} · {currentStage?currentStage.journey.filter(s=>marks.includes(s[0])).length+'/'+currentStage.journey.length+' étapes':'Parcours terminé'}</p>
   <progress value={count} max={journey.length} aria-label="Étapes du tutoriel"/>
   {next?<><p className="mentor-aside">{next[0]==='identite'?'« À la cour, on vous demandera votre nom. Commençons par ce que vous souhaitez en dire. »':'« Reprenons là où vous vous êtes arrêté. »'}</p>
     <h3>{next[1]}</h3><p>{next[2]}</p>
     <div className="mentor-row"><a className="button" href={next[4]}>{next[3]}</a>
       {next[0]==='identite'&&<a className="mentor-extra" href={characterHref('chroniques','confidences')}>Mes confidences</a>}
       {control(next[0],'Étape comprise')}</div></>:<p>« Vous avez vos repères. À vous de choisir votre prochaine aventure. »</p>}
   {expanded&&!independent&&<details><summary>Jouer une consultation</summary><p>Une scène médicale se joue avec votre accord. Vous pouvez choisir un médecin, autoriser son examen et accepter le soin proposé ou quitter la scène.</p><a href="/bibliotheque/medecine">Découvrir le Collège</a></details>}
   {expanded&&!independent&&<details><summary>Voyage, capture et rançon</summary>
      <p>Avant le départ, vérifiez le risque et la présence de patrouilles. Gardez une réserve de crédits pour votre rachat. Si le Nexus indique « Prisonnier », envoyez une missive à votre Conseil et consultez la Chambre des Rançons.</p>
      <a href="/regles/piraterie">Comprendre les protections, le fret et les geôles</a>
    </details>}
    <p className="mentor-note">Parcours facultatif. Cocher une étape enregistre votre progression sans effectuer d’action en jeu.</p>
   <div className="mentor-row">{!expanded&&<span className="mentor-directory">{!independent&&<DiscoverTabs/>} <a href={guidePath+'#precepteur'}>Toutes les étapes du tutoriel</a></span>}
    {next&&control('pause',paused?'Afficher sur mon accueil':'Masquer sur mon accueil')}</div>
   {expanded&&<h3>Les étapes du tutoriel</h3>}
   {expanded&&stages.map(stage=><details className="mentor-phase" key={stage.id} open={stage.id===currentStage?.id}><summary>{stage.label} · {stage.journey.filter(s=>marks.includes(s[0])).length}/{stage.journey.length}</summary><ol className="mentor-list">{stage.journey.map(([id,title,detail,label,href])=><li key={id}>
     <details><summary>{marks.includes(id)?'✓ ':''}{title}{next?.[0]===id?' · En cours':''}</summary>
       <p>{detail}</p><div className="mentor-row"><a href={href}>{label}</a>{control(id,marks.includes(id)?'Revoir cette étape':'Marquer comme comprise')}</div>
     </details>
   </li>)}</ol></details>)}
 </section>
}
