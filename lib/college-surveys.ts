import {initialProfile,related} from './initial-profiles'
import {publicWorlds} from './atlas'
import {audit,one,permit,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {publicCodex} from './medical-codex'
import {risk} from './medical-preview'

export const climates=[...new Set<string>([...publicCodex().map(c=>c.climate),...Object.keys(related)])]
export const grades=['Salubre','Tempéré','Sensible','Hostile','Extrême','Foyer épidémique']
const patterns:Record<string,RegExp>={
 Désert:/désert|dunes|aride/i,Glaces:/glac|polaire|neige|banquise/i,Tropiques:/tropica|équatorial/i,
 Marais:/marais|marécag|mangrove|tourbière/i,Océan:/océan|maritime|archipel/i,
 Volcans:/volcan|lave|basalte/i,Forêt:/forêt|forest|sylv/i,Cristaux:/cristal|cristaux/i,
 Altitude:/montagn|alpin|altitude/i,Orbite:/orbital/i,Nacre:/nacre/i
}
export function suggestion(biome:string){
 const matches=climates.filter(c=>patterns[c]?.test(biome))
 return matches.length===1?matches[0]:''
}
export async function surveyList(db:Db){
 const known=await publicWorlds(db)
 const profiles=await rows(db,'SELECT world,climate,grade,revision FROM college_surveys')
 return known.map(w=>({id:w.id,name:w.name,proposal:initialProfile(w),biome:w.noticeOnly?'':w.biome,
   current:profiles.find(p=>p.world===w.id)}))
}
export async function publishSurvey(db:Db,a:Actor,f:Fields){
 await permit(db,a,'régie')
 const [w]=await publicWorlds(db,f.monde)
 requireThat(w&&w.id===f.monde,'monde','Seul un monde déjà accessible dans l’Atlas peut recevoir une expertise.')
 const grade=Number(f.indice),climate=climates.find(c=>c===f.milieu)
 requireThat(climate&&Number.isInteger(grade)&&grade>=1&&grade<=grades.length,'profil','Vérifiez le milieu et son indice.')
 const version=Number(f.version)
 const changed=version===0
   ?await one(db,'INSERT INTO college_surveys(world,climate,grade,author) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING revision',[w.id,climate,grade,a.id])
   :await one(db,'UPDATE college_surveys SET climate=$2,grade=$3,author=$4,published_at=now(),revision=revision+1 WHERE world=$1 AND revision=$5 RETURNING revision',[w.id,climate,grade,a.id,version])
 requireThat(changed,'version','Cette expertise a changé. Rechargez la page.')
 await audit(db,a.id,'santé.expertise',w.id,climate+' · '+grade)
}
export async function bulletin(db:Db,world:string){
 const p=await one(db,'SELECT climate,grade,published_at FROM college_surveys WHERE world=$1',[world])
 if(!p)return null
 return {climate:p.climate,grade:p.grade,label:grades[p.grade-1],percent:risk[p.grade-1],date:p.published_at}
}
