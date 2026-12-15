import {field,requireThat,rows,type Actor,type Db,type Fields} from './db'
import {member} from './politics'
import {archiveHref,councilHref} from './palace-routes'
import {characterHref} from './character-routes'
import {careerActions,houseCareerActions,type CareerFacts} from './career-actions'
import {professionOffice} from './profession-office'
import {meetingsHome} from './encounter-formats'

export const guidePath='/jeu?vue=guide'
export const steps=[
  ['identite','Faire connaissance avec mon personnage','Relisez votre présentation et choisissez ce que la cour saura de vous.','Relire ma fiche',characterHref('identite')],
  ['maison','Découvrir ma Maison','Lisez la devise et cherchez dans les textes fondateurs une conviction que vous aimeriez défendre.','Ouvrir les textes fondateurs',archiveHref('fondation')],
  ['famille','Retrouver mes proches','Suivez une branche de votre lignage. Repérez un parent ou un allié à qui écrire.','Parcourir le lignage',archiveHref('lignage')],
  ['lettre','Écrire ma première missive','Présentez-vous à un autre personnage. Demandez-lui quelle affaire occupe la Maison.','Préparer une missive','/jeu/correspondances?onglet=rediger'],
  ['metier','Prendre mes fonctions','Repérez les services que vous pouvez rendre avec vos compétences actuelles.','Entrer dans mon bureau',characterHref('carriere')],
  ['bourse','Comprendre mes ressources','Les crédits financent vos achats. Certaines décisions engagent votre Aura. Repérez le solde disponible avant de vous engager.','Voir mes soldes',characterHref('nexus')],
  ['atlas','Situer mon monde','Trouvez votre monde dans l’Atlas et ouvrez sa notice. La consultation ne vous déplace pas.','Consulter l’Atlas','/atlas'],
  ['voyage','Préparer un passage','Comparez les destinations, les tarifs et les durées. Vous pouvez vous arrêter avant de confirmer le départ.','Voir les voyages','/jeu/voyages'],
  ['conseil','Écouter le Conseil','Parcourez les affaires de votre Maison et repérez les scrutins auxquels vous pouvez participer.','Entrer au Conseil',councilHref('salle')],
  ['rencontre','Préparer une rencontre','Consultez les invitations et les rendez-vous annoncés. Imaginez la première question que vous poserez à votre interlocuteur.','Voir les rencontres',meetingsHome],
] as const
export const guideSteps=(pilot:boolean)=>steps.filter(([id])=>pilot||!['bourse','voyage','rencontre'].includes(id))
export async function guideMarks(db:Db,account:string,person:string){
 return (await rows<{mark:string}>(db,'SELECT mark FROM player_guide_marks WHERE account=$1 AND person=$2',[account,person])).map(r=>r.mark)
}
export async function markGuide(db:Db,a:Actor,f:Fields){
 const m=await member(db,a.id)
 requireThat(m&&m.person===f.personnage,'guide','Votre personnage actif a changé. Revenez à votre accueil.')
 const mark=field(f,'repere',64)
 requireThat((mark==='pause'||steps.some(([key])=>key===mark))&&['cocher','retirer'].includes(f.operation),'guide','Repère de lecture inconnu.')
 await db.query(f.operation==='cocher'
   ?'INSERT INTO player_guide_marks(account,person,mark) VALUES($1,$2,$3) ON CONFLICT DO NOTHING'
   :'DELETE FROM player_guide_marks WHERE account=$1 AND person=$2 AND mark=$3',[a.id,m.person,mark])
}
export type Suggestion={title:string;href:string;detail:string;group:string;keywords?:string}
export function suggestions(f:CareerFacts,meetingAura:boolean):Suggestion[]{
 const list:Suggestion[]=[]
 const add=(group:string,title:string,href:string,detail:string,keywords='')=>list.push({group,title,href,detail,keywords})
 const office=professionOffice(f)
 const seen=new Set<string>()
 const work=careerActions(f)
 const house=houseCareerActions(f)
 add('Métier',office?.title??'Découvrir mon métier',characterHref('carriere'),office?.mission??'Consultez vos compétences et les conditions pour exercer un métier.','travail carrière bureau compétences profession')
 for(const action of [...(office?.primary??[]),...work,...house]){
   if(seen.has(action.id))continue
   seen.add(action.id)
   add(house.some(h=>h.id===action.id)?'Maison':'Métier',action.title,action.href,action.reason+' · '+action.detail,
     action.id==='service-metier'?'gagner crédits argent':action.id==='medecine'?'soigner médecin':action.id==='explorer'?'expédition explorer':'')
 }
 add('Maison','Retrouver un parent',archiveHref('lignage'),'Consultez les unions et filiations reconnues dans le lignage.','famille mariage cousin arbre généalogie')
 add('Maison','Lire les Archives',archiveHref('catalogue'),'Retrouvez les textes fondateurs, les chroniques accessibles et les portraits.','bibliothèque histoire lore')
 add('Relations','Écrire une missive','/jeu/correspondances?onglet=rediger','Choisissez le destinataire dans l’annuaire. Relisez votre lettre avant tout envoi.','message contacter écrire joueur')
 add('Relations','Découvrir les récits de cour','/gazette','Lisez les nouvelles publiées et cherchez des personnages à contacter.','intrigues rumeurs actualités')
 add('Voyages','Explorer les mondes','/atlas','Consultez les mondes connus et leurs ressources sans quitter votre position.','carte planète espace')
 if(f.pilot){
   add('Relations','Participer à une rencontre',meetingsHome,'Consultez les événements et les conditions de participation de chacun.','grandeur nature GN rencontrer joueurs')
   if(meetingAura)add('Relations','Gagner de l’Aura en rencontre','/jeu/rencontres','Faites valider votre présence avec le sceau de la rencontre. Le gain dépend du seuil de participants et du plafond du cycle. Consultez votre carnet.','points aura récompense')
   add('Voyages','Préparer un voyage','/jeu/voyages',f.voyages?'Vérifiez votre position, la durée et les frais avant de confirmer un passage.':'Consultez le registre des trajets. Les départs dépendent de l’ouverture des voyages et de votre situation.','porte voyager déplacer passeurs')
   if(!seen.has('explorer'))add('Voyages','Découvrir les expéditions',characterHref('carriere'),'Les expéditions personnelles requièrent le métier d’Explorateur et un site accessible. Consultez les conditions du métier.','exploration expédition')
   add('Métier','Trouver des offres de service','/jeu/professions?vue=annuaire&origine=personnage','Consultez les annonces et les conditions proposées. Une rémunération dépend de l’accord conclu.','gagner crédits argent commerce contrats')
 }
 return list
}
