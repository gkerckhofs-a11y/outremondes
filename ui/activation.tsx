import {editableSheet,finalPath,houseLabel,missingFields,sheetStatus,welcomeTitle} from '../lib/activation'
import {launchEnabled} from '../lib/feudal-v54'
import {one,pool,type Actor} from '../lib/db'
import {LinkBtn,Panel} from './shared'
export async function ActivationCard({a,guide=false}:{a:Actor;guide?:boolean}){
  const db=pool()
  const p=await one(db,`SELECT p.state,p.sheet,h.name FROM seats s JOIN people p ON p.account=s.account AND p.house=s.house
    JOIN houses h ON h.id=s.house WHERE s.account=$1 AND s.state='préparatoire' AND p.state<>'actif'`,[a.id])
  if(!p)return null
  const status=sheetStatus({state:p.state,sheet:p.sheet},await launchEnabled(db))
  return <section className="panel" style={{borderLeft:'6px solid #c47818'}} aria-labelledby="attente-activation">
    <p className="eyebrow">{guide?'Le Précepteur · Votre priorité':'Votre Nexus'} · {houseLabel(p.name)}</p>
    <h2 id="attente-activation">🟠 Votre personnage est en attente d’activation</h2>
    <ul style={{listStyle:'none',padding:0}}>
      <li>✓ Compte créé</li><li>✓ Maison rejointe</li>
      <li>{p.state==='approuvé'?'✓':'○'} Fiche de personnage validée</li>
    </ul>
    {status.remind?<><p>Votre place est réservée. Validez votre fiche pour accéder aux affaires de la Maison et recevoir un mandat dès l’activation.</p>
      <LinkBtn href={editableSheet(p.state)?finalPath(p.sheet):'/personnage'}>Terminer la création de mon personnage</LinkBtn></>:
      <><p>{status.hint}</p><a href="/personnage">Consulter ma fiche</a></>}
    {!guide&&<p><a href="/jeu?vue=guide">Que puis-je faire ?</a></p>}
  </section>
}

export function FinishSheet({sheet,house,modern,recognized,step}:{sheet:Record<string,string>;house?:string;modern:boolean;recognized:boolean;step:number}){
  const missing=missingFields(sheet)
  return <Panel title={house?welcomeTitle:'Finaliser mon personnage'}>
    {house&&<p>Votre candidature a été acceptée. Vous appartenez désormais à la {houseLabel(house)}.</p>}
    {missing.length?<><p>Il vous reste à compléter les rubriques suivantes dans votre brouillon.</p>
      <ul>{[1,2,3].map(i=>{
        const labels=missing.filter(m=>m.step===i).map(m=>m.label)
        return labels.length?<li key={i}><a href={i===step?'#etape-fiche':'/personnage?etape='+i}>Étape {i} · {labels.join(', ')}</a></li>:null
      })}</ul></>:<p>✓ Tous les champs obligatoires sont renseignés. Relisez votre fiche avant de la valider.</p>}
    {step===4?<p>{!modern?'La Régie examinera votre fiche avant l’activation.':recognized?'La validation active votre personnage et confirme votre métier et vos compétences. Vous pourrez alors recevoir des mandats.':'Votre fiche sera validée dès maintenant. Votre personnage sera activé lorsque votre Maison sera reconnue.'} La publication dans l’annuaire reste facultative. Enregistrer un brouillon vous permet de reprendre plus tard.</p>:
      !missing.length&&<a href="/personnage?etape=4">Relire ma fiche enregistrée et la valider</a>}
  </Panel>
}
