import {audit,one,permit,requireThat,type Actor,type Db,type Fields} from './db'

// La dernière décision de la Régie reste dans le journal sauvegardé avec la campagne.
export async function opening(db:Db,lock=false){
 const r=await one(db,`SELECT mode,(SELECT target FROM events WHERE action='campagne.prelancement' ORDER BY seq DESC LIMIT 1) setting FROM launch_v54 WHERE singleton`+(lock?' FOR SHARE':''))
 const active=r?.mode==='fondateurs' && ['oui-oui','oui-non','non-oui','non-non'].includes(r.setting)
 return {active,signup:!active||r?.setting.startsWith('oui'),found:active?r?.setting.endsWith('oui'):r?.mode!=='fondateurs'}
}
export async function setOpening(db:Db,a:Actor,f:Fields){
 await permit(db,a,'régie')
 requireThat(await one(db,"SELECT 1 FROM launch_v54 WHERE singleton AND mode='fondateurs' FOR UPDATE"),'phase','La campagne doit être en phase fondatrice.')
 requireThat(['oui','non'].includes(f.inscriptions)&&['oui','non'].includes(f.fondations),'phase','Choisissez les deux accès.')
 await audit(db,a.id,'campagne.prelancement',f.inscriptions+'-'+f.fondations,'Inscriptions et nouvelles fondations')
}
