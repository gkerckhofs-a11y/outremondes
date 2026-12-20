import {pool,one} from '../lib/db'

export async function nexusSituation({person,captive,position,showLocation=true}:{
  person:string
  captive:boolean
  showLocation?:boolean
  position?:{tripId?:string|null;name?:string;destinationName?:string|null}|null
}){
  const v=await one(pool(),`SELECT p.sheet->>'vie' AS life,v.hp,v.stabilized,s.state AS stasis,
    EXISTS(SELECT FROM individual_expeditions WHERE person=p.id AND state='active') AS expedition
    FROM people p LEFT JOIN nexus_vitals v ON v.person=p.id
    LEFT JOIN nexus_stases s ON s.person=p.id AND s.state IN ('active','expired')
    WHERE p.id=$1`,[person])
  if(!v)return null
  const health=v.stasis==='expired'?'Décès à confirmer':v.stasis?'Stase du Souffle':
    v.stabilized?'Stabilisé':v.hp===0?'Hors combat':v.hp===1?'Grièvement blessé':v.hp===2?'Blessé':null
  const activity=captive?null:v.expedition?'En expédition':!showLocation?null:position?.tripId?'En voyage vers '+position.destinationName:
    position?.name?(health?'Sur ':'Disponible sur ')+position.name:'Position à définir'
  const states=v.life==='décédé'?['Décédé']:[health,activity].filter(Boolean)
  if(!states.length)return null
  return <section className="panel" aria-label="Situation du personnage" style={{order:-1,gridColumn:'1 / -1',background:'linear-gradient(110deg,#0b192c,#183047)',borderLeft:'3px solid #bc9756',color:'#ffe1a5'}}>
    <strong>{states.join(' · ')}</strong>
  </section>
}
