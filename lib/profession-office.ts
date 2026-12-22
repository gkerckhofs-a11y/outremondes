import {firstSteps} from './office-guides'
import { catalogue, skills } from './catalogue'
import { careerActions, houseCareerActions, careerTargets, professionHref, type CareerAction, type CareerFacts } from './career-actions'
import { characterHref } from './character-routes'

type OfficePlan={title:string;mission:string;priorities:readonly string[];limit:string;service:string;encounters?:boolean;nexus?:boolean}
/** Les bureaux orientent vers les outils existants sans créer de permission. */
export const professionOffices:Record<string,OfficePlan>={
 INTENDANT:{title:'Bureau de l’Intendant',mission:'Préservez la prospérité des domaines et préparez les décisions de la Maison.',priorities:['actes-intendance','intendance','convois','commerce','domaines','conseil'],limit:'Le titre ou le mandat ouvre les comptes et les dépenses collectives. Les spécialistes peuvent préparer et transmettre des projets d’actes sans mandat de signature.',service:'GESTION'},
 DIPLOMATE:{title:'Cabinet diplomatique',mission:'Écoutez les délégations, rapprochez leurs intérêts et portez les projets d’accord au Conseil.',priorities:['lettres-creance','actes-diplomatie','diplomatie','conseil','vassalite','analyse'],limit:'Les accords exigent les délibérations et les signatures habilitées. Une lettre de mission ne vaut pas pouvoir de ratification.',service:'CONTRATS',encounters:true},
 HERAUT:{title:'Cabinet héraldique',mission:'Reconstituez la mémoire des lignages, examinez les pièces et transmettez vos conclusions au registre.',priorities:['genealogie','lignage','analyse'],limit:'La recherche généalogique dépend de son ouverture ; reconnaître une filiation ou un titre relève des procédures et mandats du registre.',service:'HERALDIQUE'},
 COURTISAN:{title:'Salon du Courtisan',mission:'Entretenez vos relations, recueillez les échos des cours et faites circuler les nouvelles.',priorities:['rumeurs','diplomatie','analyse','arts'],limit:'Les feuillets passent par la modération. Les missives et informations reçues conservent leurs droits de lecture.',service:'PROTOCOLE',encounters:true},
 OFFICIER:{title:'Cabinet de l’Officier',mission:'Préparez vos opérations et veillez à la continuité du commandement.',priorities:['guerre','convois','plis','analyse'],limit:'Une nomination effective et Commandement sont requis pour les ordres ; le titre de la Maison conserve ses pouvoirs.',service:'COMMANDEMENT',encounters:true},
 NEGOCIANT:{title:'Comptoir du Négociant',mission:'Rapprochez fournisseurs et acquéreurs, négociez les conditions et suivez les affaires conclues.',priorities:['encheres','commerce','bourse','actes-intendance','convois','argentier'],limit:'Les ventes collectives exigent Négoce et l’autorité d’intendance. Les compagnies et enchères suivent leurs propres mandats.',service:'NEGOCE'},
 BANQUIER_COURTIER:{title:'Bureau de l’Argentier',mission:'Organisez les financements et préparez les engagements de crédit.',priorities:['argentier','intendance','actes-intendance','commerce'],limit:'Le financement exige le consentement des parties et les droits sur les comptes.',service:'COMPTES'},
 CHERCHEUR_ARCHIVISTE:{title:'Cabinet des recherches',mission:'Confrontez les sources, examinez les vestiges et soumettez des conclusions étayées.',priorities:['sciences','analyse','etudes','genealogie'],limit:'Un laboratoire actif, son autorisation et un mécène sont nécessaires aux recherches scientifiques concernées.',service:'RECHERCHE'},
 INGENIEUR_ARTISAN:{title:'Atelier de l’Ingénieur',mission:'Étudiez les plans, rassemblez les composants et réalisez les commandes confiées.',priorities:['atelier','commandes-metier','actes-intendance','analyse','sciences','domaines'],limit:'Les recettes, installations, composants et droits d’utilisation déterminent les fabrications. La construction collective reste signée par son mandataire.',service:'ATELIER',nexus:true},
 MEDECIN:{title:'Cabinet du Médecin',mission:'Portez secours aux personnages et consignez les soins de fiction qu’ils acceptent.',priorities:['medecine','atelier','commandes-metier','analyse','sciences'],limit:'Les soins du Nexus exigent la compétence et le consentement ; les scènes médicales et l’alchimie gardent leurs conditions propres.',service:'MEDECINE',nexus:true},
 NAVIGATEUR_PASSEUR:{title:'Cabinet des traversées',mission:'Lisez les routes, étudiez les passages et accompagnez les entreprises d’exploration.',priorities:['bureau-passeurs','voyage-metier','etudes','convois','analyse'],limit:'Le métier ne délivre pas de visa ou de mandat des Passeurs ; les voyages civils sont organisés au bureau des voyages.',service:'NAVIGATION'},
 EXPLORATEUR:{title:'Bureau des Explorateurs',mission:'Rassemblez un équipage, suivez les pistes et ramenez des observations nouvelles.',priorities:['explorer','voyage-metier','etudes','plis','analyse'],limit:'Les sites dépendent de la présence et des autorisations. Une découverte reconnue n’est publique qu’après la procédure prévue.',service:'CARTOGRAPHIE'},
 MENESTREL_ARTISTE:{title:'Atelier du Ménestrel',mission:'Composez des œuvres, échangez avec vos mécènes et faites vivre la mémoire des Maisons.',priorities:['arts','commandes-metier','atelier','ballet-lames'],limit:'Reconnaissance, prestige et fresques exigent les conditions et mandats correspondants.',service:'ARTS',encounters:true},
 CHRONIQUEUR:{title:'Cabinet du Chroniqueur',mission:'Recueillez les témoignages et confiez à la plume les nouvelles dignes de mémoire.',priorities:['gazette','arts','analyse'],limit:'La Gazette est soumise à une relecture mandatée et indépendante. Les notices encyclopédiques dépendent des compétences réellement acquises.',service:'CHRONIQUE',encounters:true},
 ECLAIREUR_COURTIER:{title:'Cabinet du Renseignement',mission:'Examinez les pistes et distinguez les faits observés des conjectures.',priorities:['renseignement','analyse','plis','etudes'],limit:'Les missions militaires exigent le métier, la compétence et les droits sur la cible ; les rapports restent réservés aux destinataires.',service:'RENSEIGNEMENTS'},
 DESSERVANT:{title:'Cabinet du Souffle',mission:'Étudiez les rites et accompagnez votre communauté selon la tradition reconnue.',priorities:['souffle','analyse','chapitre'],limit:'Ordination, charges, promulgations et votes obéissent à leurs propres procédures.',service:'THEOLOGIE',encounters:true},
 ECUYER:{title:'Cabinet de l’Écuyer',mission:'Servez auprès d’un maître et rassemblez les pièces de votre parcours chevaleresque.',priorities:['chapitre','plis','guerre'],limit:'Un mentor habilité et une reconnaissance sont requis ; une compétence civile ne confère ni dignité ni relique.',service:'CEREMONIAL',encounters:true,nexus:true},
 GARDIEN_CEREMONIALS:{title:'Cabinet des Cérémonials',mission:'Préparez les audiences, les réceptions et les usages des grandes Maisons.',priorities:['ceremonials','diplomatie','lignage','arts'],limit:'Les organisateurs et mandataires conservent la validation des actes. Préparez vos cérémonies dans les dossiers des rencontres et recueillez les attestations prévues.',service:'PROTOCOLE',encounters:true},
 LEGIONNAIRE:{title:'Carnet du Légionnaire',mission:'Rejoignez les missions reconnues, rendez compte de vos services et préparez votre progression.',priorities:['plis','guerre','rencontres-metier','convois'],limit:'Le métier ne confère pas d’ordre militaire. Les affectations individuelles se conviennent dans le cadre des missions et des engagements reconnus.',service:'COMBAT_CONVENTIONNEL',encounters:true,nexus:true},
 GARDE:{title:'Carnet de la Garde',mission:'Veillez sur les personnes et biens confiés et consignez les services accomplis.',priorities:['plis','service-metier','commandes-metier','rencontres-metier','guerre','diplomatie'],limit:'Le mandat et le consentement déterminent les missions. Les services de garde et d’escorte se conviennent avec les mandants et les participants aux scènes.',service:'PROTECTION',encounters:true,nexus:true},
 DUELLISTE_COUR:{title:'Salle des Lames de cour',mission:'Cultivez l’art des écoles et préparez les rencontres de lames consenties.',priorities:['ballet-lames','plis','rencontres-metier','preuves-metier','arts'],limit:'Les grades, les témoins, le consentement et les règles de scène conditionnent les défis.',service:'ESCRIME',encounters:true},
 LAME_LIBRE:{title:'Cabinet de la Lame libre',mission:'Proposez vos services, développez votre maîtrise et recherchez des défis reconnus.',priorities:['ballet-lames','service-metier','rencontres-metier','plis','guerre'],limit:'Les compétences et grades ne remplacent ni un mandat militaire ni le consentement des partenaires.',service:'ESCRIME',encounters:true},
}
export function professionOffice(f:CareerFacts){
 const plan=f.profession?professionOffices[f.profession]:undefined
 if(!plan)return null
 const available=[...careerActions(f),...houseCareerActions(f)]
 if(f.pilot&&!available.some(a=>a.id==='commerce'))
   available.push({id:'bourse',title:'Bourse des matières',href:'/jeu/comptoirs',reason:'Membre de Maison',detail:'Consulter les cours et les offres. Les ventes collectives exigent Négoce et un mandat.',mode:'consultation'})
 const primary:CareerAction[]=plan.priorities.flatMap(id=>available.filter(a=>a.id===id))
 if(f.pilot&&f.skills.includes(plan.service)){
  primary.push({id:'service-metier',title:'Proposer mes services',href:professionHref('annuaire')+'&proposer=1&type=service&competence='+encodeURIComponent(plan.service)+'#mes-services',reason:skills.get(plan.service)?.name??plan.service,detail:'Publier ou retrouver votre offre dans l’annuaire et convenir des prestations. Les commandes et attestations restent distinctes.',mode:'action'})
 }
 if(f.pilot){
  primary.push({id:'preuves-metier',title:'Consigner mes réalisations',href:careerTargets.evidence,reason:'Compétences acquises',detail:'Déposer vos preuves et retrouver votre formation. Une attestation indépendante est nécessaire pour la reconnaissance.',mode:'conditions'})
  if(plan.encounters)primary.push({id:'rencontres-metier',title:'Mes rencontres et missions',href:'/jeu/rencontres',reason:'Dossiers accessibles',detail:'Retrouver les cartons et missions, sous réserve des invitations et consentements.',mode:'consultation'})
  if(f.voyages&&(f.profession==='NAVIGATEUR_PASSEUR'||f.profession==='EXPLORATEUR'))primary.push({id:'voyage-metier',title:'Préparer un voyage',href:'/jeu/voyages',reason:'Voyages civils ouverts',detail:'Consulter les trajets, leurs coûts et la position de votre personnage.',mode:'conditions'})
 }
 if(plan.nexus)primary.push({id:'nexus-metier',title:'Mon Nexus',href:characterHref('nexus'),reason:'Dossier personnel',detail:'Retrouver vos interventions ou missions accessibles. Les services dépendent des compétences et du consentement.',mode:'consultation'})
 if(f.pilot&&(plan.priorities.includes('commandes-metier')||primary.length<3))
   primary.push({id:'commandes-metier',title:'Mes commandes',href:careerTargets.orders,reason:'Dossiers personnels',detail:'Suivre vos commandes, les livraisons attendues et les remises.',mode:'action'})
 const specialist=primary.find(a=>a.id===firstSteps[f.profession as keyof typeof firstSteps]?.[0])
 const start=specialist??primary.find(a=>a.id==='service-metier')
 // L’ordre du métier ne peut promouvoir que des dossiers déjà accessibles.
 const ranked=[start,...plan.priorities.map(id=>primary.find(a=>a.id===id)),...primary]
 const shortcuts:CareerAction[]=[]
 for(const action of ranked){
   if(action&&!shortcuts.some(a=>a.href===action.href))shortcuts.push(action)
   if(shortcuts.length===4)break
 }
 return {...plan,primary,shortcuts,specialist,required:catalogue.jobs.find(j=>j.id===f.profession)?.initial??[]}
}
