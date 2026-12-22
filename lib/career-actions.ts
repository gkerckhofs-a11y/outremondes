import { item, type NavItem } from './section-navigation'
import { characterHref } from './character-routes'
import { councilHref, diplomaticActsPath, diplomaticCredentialsPath, houseActsPath, palaceHref, warHref } from './palace-routes'
import { canPrepareHouseAct } from './house-act-rules'
import { ceremonialsPath, canPrepareCeremony } from './ceremonial-rules'

export const professionHref = (view: string) => '/jeu/professions?vue='+view+'&origine=personnage'
export const careerTargets={
  services:professionHref('annuaire')+'#mes-services',
  orders:professionHref('commandes')+'#mes-commandes',
  lessons:professionHref('parcours')+'#mes-formations',
  evidence:professionHref('parcours')+'#mes-realisations',
}
export const careerHome = characterHref('carriere')
export const careerServices = [
  item('bureau','Mon bureau',careerHome),
  item('commandes','Mes commandes',professionHref('commandes')),
  item('parcours','Formation',professionHref('parcours')),
  item('annuaire','Annuaire',professionHref('annuaire')),
  item('guildes','Mes affiliations',professionHref('guildes')),
] as const
export function careerCurrent(path:string,view?:string) {
  return path==='/jeu/professions' && careerServices.some(x=>x.id===view)
    ? view! : path==='/jeu/professions'&&!view?'annuaire':'bureau'
}
export type CareerAction = {
  id:string; title:string; href:string; reason:string; detail:string;
  mode:'action'|'conditions'|'consultation';
}
export type CareerFacts = {
  duty?:{id:string;content:string};
  profession:string|null; skills:readonly string[]; pilot:boolean; cycleOpen:boolean;
  workshop:boolean; workshopHistory:boolean; apothecary:boolean;
  exploration:boolean; explorationHistory:boolean; voyages:boolean; voyageHistory:boolean;
  health:boolean; healthHistory:boolean; lineage:boolean; lineageHistory:boolean;
  souffle:boolean; religiousOffice:boolean; knight:boolean; chapterHistory:boolean;
  personalPlis:boolean; researchLab:boolean; scienceHistory:boolean; studyHistory:boolean; artHistory:boolean;
  teaching:boolean; guildTreasurer:boolean;
  war:boolean; intelligence:boolean; lord:boolean; council:boolean; treasuryRead:boolean;
  treasuryManage:boolean; recruit:boolean; oath:boolean; command:boolean; argentier:boolean;
}
const card = (id:string,title:string,href:string,reason:string,detail:string,mode:CareerAction['mode']='conditions'):CareerAction =>
  ({id,title,href,reason,detail,mode})
export function careerActions(f:CareerFacts):CareerAction[] {
  const has=(...keys:string[])=>keys.some(k=>f.skills.includes(k))
  const actions:CareerAction[]=[]
  if(f.pilot&&(f.treasuryManage||canPrepareHouseAct(f.skills,'construction')||canPrepareHouseAct(f.skills,'convoi')||canPrepareHouseAct(f.skills,'budget')||canPrepareHouseAct(f.skills,'vente')))
    actions.push(card('actes-intendance','Préparer ou examiner les actes d’intendance',houseActsPath,'Compétences économiques ou autorité d’intendance','Préparer un budget, un ouvrage, un convoi ou une offre sans engager les ressources ; la signature requiert l’autorité correspondante.'))
  if(f.council||f.lord||canPrepareHouseAct(f.skills,'alliance'))actions.push(card('actes-diplomatie','Préparer ou examiner les projets de traités',diplomaticActsPath,'Contrats, Protocole ou autorité du Conseil','Proposer un texte privé puis le soumettre à l’autorité compétente. Les votes et signatures des Conseils restent nécessaires.'))
  if(f.profession==='DIPLOMATE'||f.council||f.lord||has('CONTRATS','PROTOCOLE'))actions.push(card('lettres-creance','Lettres de créance et missions',diplomaticCredentialsPath,'Diplomatie et mandat de représentation','Retrouver les lettres officielles et vos instructions privées ; la signature d’un traité relève toujours du Conseil.'))
  if(f.profession==='GARDIEN_CEREMONIALS'||canPrepareCeremony(f))actions.push(card('ceremonials','Registre des cérémonials et étiquette',ceremonialsPath,'Protocole, Cérémonial ou métier de Gardien','Préparer les cérémonies confiées par un hôte. Les Gardiens rédigent les règles d’étiquette, soumises à une relecture indépendante.'))
  if(f.profession==='NAVIGATEUR_PASSEUR'||f.voyageHistory||f.voyages)actions.push(card('bureau-passeurs','Bureau des Passeurs','/jeu/voyages?vue=passeurs','Voyages et compétence Navigation','Consulter les avis ; les Navigateurs-passeurs peuvent préparer une traversée. L’homologation exige le mandat de passage.','conditions'))
  if(f.pilot) {
    if(has('ESCRIME','BOTTES_ESCRIME','BALLET_DES_LAMES')||['DUELLISTE_COUR','LAME_LIBRE'].includes(f.profession||''))actions.push(card('ballet-lames','Ballet des Lames et écoles',professionHref('parcours')+'#ballet-des-lames','Métier ou compétence de la lame','Consulter les écoles, déposer un dossier de grade ou proposer un défi volontaire. Mises et dotations facultatives, consenties et constatées.','action'))
    if(has('ARTS','CHRONIQUE')||f.artHistory)actions.push(card('arts','Œuvres et prestige',professionHref('arts'),
      has('ARTS','CHRONIQUE')?'Arts ou Chronique':'Dossier antérieur',
      'Présenter une version de votre œuvre et retrouver les reconnaissances. Effet de cycle soumis au barème et à la procédure.',has('ARTS','CHRONIQUE')?'conditions':'consultation'))
    if(has('RECHERCHE')||f.scienceHistory||f.teaching||f.guildTreasurer)actions.push(card('sciences','Recherches et établissements',professionHref('sciences'),
      has('RECHERCHE')?'Recherche':f.teaching?'Mandat d’enseignement':f.guildTreasurer?'Trésorerie de guilde':'Dossier de recherche',
      has('RECHERCHE')&&!f.researchLab?'Pour lancer une recherche, obtenez un accès à un laboratoire actif et l’accord d’un mécène.':'Retrouver les projets, les laboratoires et les accords de financement.'))
    if(has('CARTOGRAPHIE','NAVIGATION','RECHERCHE')||f.studyHistory)actions.push(card('etudes','Études cartographiques',professionHref('expeditions'),
      has('CARTOGRAPHIE')?'Cartographie':has('NAVIGATION','RECHERCHE')?'Navigation ou Recherche':'Dossier partagé ou antérieur',
      has('CARTOGRAPHIE')?'Composer une étude sur une piste autorisée, avec un partenaire habilité.':'Participer selon la compétence, l’invitation et les droits sur la piste.'))
    if(has('ANALYSE','RENSEIGNEMENTS'))actions.push(card('analyse','Analyser un document',professionHref('salons'),
      'Analyse ou Renseignements','Les indices dépendent du support, des droits de lecture et de la compétence demandée.'))
    if(f.workshopHistory||f.workshop&&(f.profession==='INGENIEUR_ARTISAN'||f.profession==='MENESTREL_ARTISTE'||f.profession==='MEDECIN'&&f.apothecary))
      actions.push(card('atelier','Grimoire et atelier','/jeu/ateliers?origine=personnage',f.workshopHistory?'Métier ou travaux conservés':'Métier et spécialisation',
        'Consulter les plans et travaux. La fabrication exige le métier, le savoir et les composants prévus.'))
    if(f.explorationHistory||f.exploration&&f.profession==='EXPLORATEUR')
      actions.push(card('explorer','Carnet d’exploration','/jeu/exploration?origine=personnage','Explorateur ou dossier accessible','Retrouver les sites et les dossiers. Les départs exigent le métier d’Explorateur et les conditions du site.'))
    if(f.healthHistory||f.health&&f.profession==='MEDECIN')
      actions.push(card('medecine','Scènes de santé et soins','/jeu/sante?origine=personnage',f.profession==='MEDECIN'?'Médecin':'Scène personnelle',
        'Consulter les scènes autorisées ; les soins fictionnels exigent le métier et le consentement du patient.'))
    if(f.profession==='NEGOCIANT')actions.push(card('encheres','Ventes aux enchères','/jeu/encheres','Négociant','Consulter les ventes et accepter les mandats reçus selon les conditions du cycle.'))
    if(f.knight||f.chapterHistory||f.profession==='ECUYER'||has('LAME_ENERGETIQUE','CHAMP_CHEVALERESQUE'))
      actions.push(card('chapitre','Parcours chevaleresque',professionHref('chapitres'),f.knight?'Investiture reconnue':'Écuyer, compétence ou dossier de chapitre',
        'Suivre la formation, la garde et la communion selon l’investiture et les droits. Une compétence ne confère pas la chevalerie.'))
    if(f.souffle&&(f.profession==='DESSERVANT'||f.religiousOffice||has('THEOLOGIE','CEREMONIAL')))
      actions.push(card('souffle','Institutions du Souffle',professionHref('souffle'),'Théologie, cérémonial ou charge','Suivre les institutions ; les ordinations et les actes restent soumis aux charges reconnues.'))
    if(f.personalPlis)actions.push(card('plis','Mes plis et missions',professionHref('plis'),'Dossier personnel','Retrouver les invitations et missions qui vous ont été confiées.','action'))
  }
  if(f.profession==='CHRONIQUEUR')actions.push(card('gazette','Proposer un article à la Gazette','/bibliotheque/contribuer?collection=gazette','Chroniqueur','Soumettre un récit sourcé à la rédaction. La publication exige un relecteur mandaté indépendant.','action'))
  if(f.profession==='COURTISAN')actions.push(card('rumeurs','Rédiger un feuillet de rumeurs','/jeu/rumeurs','Courtisan','Soumettre un feuillet sous votre nom de plume, selon la modération.','action'))
  if(f.lineage&&(f.profession==='HERAUT'&&has('ARCHIVES','HERALDIQUE')||f.lineageHistory))
    actions.push(card('genealogie','Recherches généalogiques','/jeu/lignages?vue=recherches','Héraut ou dossier de recherche','Suivre les recherches, commandes et étapes autorisées par les compétences.'))
  return actions
}
export function houseCareerActions(f:CareerFacts):CareerAction[] {
  const has=(...keys:string[])=>keys.some(k=>f.skills.includes(k))
  const a:CareerAction[]=[]
  if(f.council)a.push(card('conseil','Conseil de ma Maison',councilHref('salle'),'Titre ou mandat de conseiller','Convoquer et suivre les délibérations selon vos droits.','action'))
  else a.push(card('conseil','Conseil de ma Maison',councilHref('salle'),'Membre de la Maison','Consulter les dossiers et scrutins qui vous sont accessibles.','consultation'))
  if(f.treasuryRead)a.push(card('intendance','Intendance et budget',palaceHref('intendance'),f.treasuryManage?'Titre ou mandat d’intendance':'Mandat de conseiller',
    f.treasuryManage?'Consulter les comptes et engager la Maison dans la limite de vos droits.':'Consulter les comptes ; la gestion requiert le mandat correspondant.',f.treasuryManage?'conditions':'consultation'))
  if(f.pilot&&f.treasuryManage&&has('NEGOCE'))a.push(card('commerce','Ventes pour ma Maison','/jeu/comptoirs','Négoce et droit de gestion','Les offres collectives restent soumises aux stocks et au cycle.'))
  if(f.pilot&&f.argentier)a.push(card('argentier','Bureau de l’Argentier','/jeu/intendance?vue=argentier','Droit ou dossier financier','Suivre les cours, les engagements et la trésorerie selon vos droits.'))
  if(f.pilot&&f.treasuryManage)a.push(card('convois','Convois et dépôts','/jeu/convois','Titre ou mandat d’intendance','Préparer les mouvements de stocks selon les dépôts, les droits et le cycle.'))
  if(f.council||f.oath||has('CONTRATS','PROTOCOLE'))a.push(card('diplomatie','Diplomatie et accords',councilHref('diplomatie'),f.oath?'Titre ou mandat de proposition':'Compétence ou participation au Conseil','Négocier et suivre les dossiers ; les signataires habilités prennent les décisions.',f.oath?'conditions':'consultation'))
  if(f.oath)a.push(card('vassalite','Vassalité',palaceHref('vassalite'),'Titre ou mandat de proposition','Préparer les actes de vassalité selon la procédure du Conseil.'))
  if(f.recruit)a.push(card('compagnons','Recrutement et compagnons',palaceHref('compagnons'),'Fondateur ou mandat','Suivre les candidatures et les tâches ouvertes par votre autorisation.'))
  if(f.war&&(f.lord||f.command||has('COMMANDEMENT','LOGISTIQUE')))a.push(card('guerre','Salle de guerre',warHref(),f.command?'Commandement vérifié pour ce cycle':f.lord?'Titulaire de la Maison':'Compétence militaire ou logistique',
    f.command?'Accéder aux ordres de vos formations habilitées.':'Consulter et préparer ; les ordres exigent une autorisation de commandement en vigueur.',f.command?'conditions':'consultation'))
  if(f.war&&f.intelligence&&f.profession==='ECLAIREUR_COURTIER'&&has('RENSEIGNEMENTS'))a.push(card('renseignement','Renseignement militaire','/jeu/chroniques-militaires','Espion / Contre-espion et Renseignements','Consulter les rapports et les missions ouvertes au cycle.'))
  if(has('HERALDIQUE','ARCHIVES'))a.push(card('lignage','Lignage de ma Maison',palaceHref('lignage'),'Héraldique ou Archives','Consulter la généalogie de la Maison et transmettre des pièces ; les rectifications suivent leurs propres droits.','consultation'))
  if(f.treasuryRead||has('GESTION','LOGISTIQUE','CARTOGRAPHIE','INGENIERIE'))a.push(card('domaines','Domaines de ma Maison',palaceHref('domaines'),'Connaissance des domaines','Consulter les fiefs et les données territoriales accessibles.','consultation'))
  return a
}
