import {lessons,attendanceNote,type LessonId} from './activity-lessons'
import {field,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {activePlayer} from './politics'
import {archiveHref,councilHref} from './palace-routes'
import {characterHref} from './character-routes'
import {careerActions,houseCareerActions,type CareerFacts} from './career-actions'
import {professionOffice} from './profession-office'
import {meetingsHome} from './encounter-formats'

export const guidePath='/jeu?vue=guide'
export const welcomeMark='bienvenue-v1'
export function welcomeOpen(marks:readonly string[],first:Date|null,now=Date.now()){
 return !marks.includes(welcomeMark)&&(!first||now-first.getTime()<24*60*60*1000)
}
export const steps=[
  ['identite','Faire connaissance avec mon personnage','Relisez votre présentation et choisissez ce que la cour saura de vous.','Relire ma fiche',characterHref('identite')],
  ['maison','Découvrir ma Maison','Lisez la devise et cherchez dans les textes fondateurs une conviction que vous aimeriez défendre.','Ouvrir les textes fondateurs',archiveHref('fondation')],
  ['famille','Retrouver mes proches','Dans Mon personnage → Ma légende, retrouvez Dignités, Lignage et Chroniques. Suivez une branche de votre lignage. Repérez un parent ou un allié à qui écrire.','Parcourir le lignage',characterHref('dignites')+'#lignage'],
  ['lettre','Écrire ma première missive','Dans Mon personnage → Correspondances, présentez-vous à un autre personnage. Demandez-lui quelle affaire occupe la Maison.','Préparer une missive','/jeu/correspondances?onglet=rediger'],
  ['metier','Prendre mes fonctions','Repérez les services que vous pouvez rendre avec vos compétences actuelles.','Entrer dans mon bureau',characterHref('carriere')],
  ['bourse','Comprendre mes ressources','Les crédits financent vos achats. Certaines décisions engagent votre Aura. Repérez le solde disponible avant de vous engager.','Voir mes soldes',characterHref('nexus')],
  ['atlas','Situer mon monde','Ouvrez l’Atlas depuis le menu principal. Choisissez un monde puis « Découvrir ». Les boutiques illustrées indiquent où vous rendre. La consultation ne vous déplace pas.','Consulter l’Atlas','/atlas'],
  ['voyage','Préparer un passage','Vérifiez Ma position dans Mon Nexus. Comparez les destinations, les tarifs, les durées et le risque pirate. Prévoyez une marge avant une rencontre et gardez des crédits pour une éventuelle rançon. Après l’arrivée, les achats locaux sont possibles. « Explorer ce monde » apparaît sur place si un nouveau monde possède un site inédit accessible à votre personnage. Vous pouvez vous arrêter avant de confirmer le départ.','Voir les voyages','/jeu/voyages'],
  ['conseil','Écouter le Conseil','Parcourez les affaires de votre Maison et repérez les scrutins auxquels vous pouvez participer.','Entrer au Conseil',councilHref('salle')],
  ['rencontre','Préparer une rencontre','Consultez les invitations et les rendez-vous annoncés. Imaginez la première question que vous poserez à votre interlocuteur.','Voir les rencontres',meetingsHome],
] as const
export const guideSteps=(pilot:boolean)=>steps.filter(([id])=>pilot||!['bourse','voyage','rencontre'].includes(id))
// Learning stages only: none of these marks grant access or perform a game action.
export const guideStages=[
 {id:'premier-jour',label:'Premiers pas',steps:['identite','maison','lettre']},
 {id:'decouverte',label:'Découvrir les possibilités',steps:['metier','bourse','atlas','famille','conseil','voyage','rencontre']},
] as const
const independentPlace=['place','Trouver ma place','Vous pouvez jouer sans Maison. Si vous le souhaitez, posez vos questions aux recruteurs ou préparez un projet de Maison.','Ouvrir le salon des Sans Maison','/jeu/politique?vue=sans-maison'] as const
type GuideStep=readonly [string,string,string,string,string]
export function guideJourney(pilot:boolean,independent=false){
 const allowed:readonly GuideStep[]=guideSteps(pilot)
 return guideStages.map(stage=>({...stage,journey:stage.steps.flatMap((id):GuideStep[]=>{
   if(independent){
     if(id==='maison')return [independentPlace]
     if(id==='famille'||id==='conseil')return []
     if(id==='lettre')return [['lettre','Écrire ma première missive','Présentez-vous à un autre personnage ou posez une question dans le salon des Sans Maison.','Préparer une missive','/jeu/correspondances?onglet=rediger']]
   }
   return allowed.filter(s=>s[0]===id)
 })}))
}
export function guideProgress(pilot:boolean,marks:readonly string[],first:Date|null,now=Date.now(),independent=false){
 const stages=guideJourney(pilot,independent)
 const journey=stages.flatMap(stage=>stage.journey)
 const stage=stages.find(s=>s.journey.some(step=>!marks.includes(step[0])))
 const started=journey.some(step=>marks.includes(step[0]))
 const firstDay=!first||now-first.getTime()<24*60*60*1000
 const finished=!stage
 const show=!finished&&!marks.includes('pause')&&(firstDay||marks.includes('epingle')||(started&&stage?.id==='premier-jour'))
 return {stage,finished,show,firstDay,started}
}
export async function guideMarks(db:Db,account:string,person:string){
 return (await rows<{mark:string}>(db,'SELECT mark FROM player_guide_marks WHERE account=$1 AND person=$2',[account,person])).map(r=>r.mark)
}
export async function markGuide(db:Db,a:Actor,f:Fields){
 const m=await activePlayer(db,a.id)
 requireThat(m&&m.person===f.personnage,'guide','Votre personnage actif a changé. Revenez à votre accueil.')
 const mark=field(f,'repere',64)
 requireThat((mark==='pause'||mark===welcomeMark||mark===independentPlace[0]&&!m.house||steps.some(([key])=>key===mark))&&['cocher','retirer'].includes(f.operation),'guide','Repère de lecture inconnu.')
 if(mark==='pause'){
   if(f.operation==='retirer')await db.query("INSERT INTO player_guide_marks(account,person,mark) VALUES($1,$2,'epingle') ON CONFLICT DO NOTHING",[a.id,m.person])
   else await db.query("DELETE FROM player_guide_marks WHERE account=$1 AND person=$2 AND mark='epingle'",[a.id,m.person])
 }
 await db.query(f.operation==='cocher'
   ?'INSERT INTO player_guide_marks(account,person,mark) VALUES($1,$2,$3) ON CONFLICT DO NOTHING'
   :'DELETE FROM player_guide_marks WHERE account=$1 AND person=$2 AND mark=$3',[a.id,m.person,mark])
}
export type Suggestion={id:string;steps:readonly string[];note?:string;title:string;href:string;detail:string;group:string;keywords?:string}
export function suggestions(f:CareerFacts,meetingAura:Parameters<typeof attendanceNote>[0]|null):Suggestion[]{
 const list:Suggestion[]=[]
 const add=(id:string,group:string,title:string,href:string,detail:string,keywords='',note?:string)=>
   list.push({id,steps:Object.hasOwn(lessons,id)?lessons[id as LessonId]:[detail,'Vérifiez les conditions indiquées dans le dossier avant de vous engager.','En cas de doute, consultez les règles liées à votre métier.'],group,title,href,detail,keywords,note})
 const office=professionOffice(f)
 const seen=new Set<string>()
 const work=careerActions(f)
 const house=houseCareerActions(f)
 add('bureau','Métier',office?.title??'Découvrir mon métier',characterHref('carriere'),office?.mission??'Consultez vos compétences et les conditions pour exercer un métier.','travail carrière bureau compétences profession',office?.limit)
 for(const action of [...(office?.primary??[]),...work,...house]){
   // Le voyage civil figure déjà dans Voyages, y compris pour les Passeurs.
   if(seen.has(action.id)||action.id==='voyage-metier')continue
   seen.add(action.id)
   add(action.id,house.some(h=>h.id===action.id)?'Maison':'Métier',action.title,action.href,action.detail,
     action.id==='service-metier'?'gagner crédits argent':action.id==='medecine'?'soigner médecin':action.id==='explorer'?'expédition explorer':'', 'Accès lié à votre dossier · '+action.reason)
 }
 add('parent','Maison','Retrouver un parent',archiveHref('lignage'),'Consultez les unions et filiations reconnues dans le lignage.','famille mariage cousin arbre généalogie parents lignage')
 add('archives','Maison','Lire les Archives',archiveHref('catalogue'),'Retrouvez les textes fondateurs, les chroniques accessibles et les portraits.','bibliothèque histoire lore')
 add('missive','Relations','Écrire une missive','/jeu/correspondances?onglet=rediger','Écrivez en privé à un autre personnage pour demander une audience, solliciter un service ou renouer un lien familial.','message contacter écrire joueur courrier envoyer lettre')
 add('presse','Relations','Découvrir les récits de cour','/gazette','Lisez les nouvelles publiées et cherchez des personnages à contacter.','intrigues rumeurs actualités')
 add('atlas','Voyages','Explorer les mondes','/atlas','Consultez les mondes connus et leurs ressources sans quitter votre position.','carte planète espace')
 if(f.pilot){
   add('rencontre','Relations','Participer à une rencontre',meetingsHome,'Consultez les événements et les conditions de participation de chacun.','grandeur nature GN rencontrer joueurs')
   if(meetingAura)add('aura','Relations','Gagner de l’Aura en rencontre','/jeu/rencontres','Le sceau est le code QR qui atteste votre présence sur place. L’inscription seule ne donne pas de points.','points aura récompense QR code présence',attendanceNote(meetingAura))
   add('escale','Voyages','Ma planète','/jeu/ma-planete','Retrouvez les voyageurs présents, entrez dans une auberge et choisissez votre nom de couverture.','auberge incognito espion présence hospitalité forum parler boutique')
   add(f.voyages?'voyage':'attente','Voyages','Préparer un voyage','/jeu/voyages',f.voyages?'Rejoignez un autre monde par les Portes. Vous pouvez comparer les trajets et leur coût avant de vous décider.':'Consultez le registre des trajets. Les départs dépendent de l’ouverture des voyages et de votre situation.','porte voyager déplacer passeurs partir trajet prix devis destination')
   if(!seen.has('explorer'))add('expeditions','Voyages','Découvrir les expéditions',characterHref('carriere'),'Les expéditions personnelles requièrent le métier d’Explorateur et un site accessible. Consultez les conditions du métier.','exploration expédition')
   add('annuaire','Métier','Trouver des offres de service','/jeu/professions?vue=annuaire&origine=personnage','Consultez les annonces et les conditions proposées. Une rémunération dépend de l’accord conclu.','gagner crédits argent commerce contrats')
 }
 return list
}
