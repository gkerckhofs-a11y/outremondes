export const formats: Record<string, string[]> = {
  'Conseil de Maison': [
    'Accueil du Conseil',
    'Propositions des conseillers',
    'Texte à transmettre au vote',
  ],
  Bal: ['Accueil et présentations', 'Danse ou conversation', 'Dernier toast'],
  Mariage: ['Accueil des familles', 'Paroles des personnes concernées', 'Réception'],
  Funérailles: ['Accueil des proches', 'Lectures et témoignages volontaires', 'Hommage'],
  'Banquet diplomatique': ['Accueil des délégations', 'Repas et entretiens', 'Toast des Maisons'],
  'Salon littéraire': ['Ouverture du salon', 'Lectures et discussion', 'Dernière lecture'],
  'Audience seigneuriale': ['Présentation des délégations', 'Audiences', 'Congé de la cour'],
  'Visite de courtoisie': ['Présentations', 'Conversation', 'Prise de congé'],
  Investiture: ['Accueil des témoins', 'Lecture de l’acte reconnu', 'Réception'],
  'Réception des débutants': ['Accueil', 'Présentation des Maisons', 'Rencontres libres'],
  'Jardin des Arts': ['Accueil des artistes', 'Œuvres et lectures', 'Échanges avec les auteurs'],
  'Marché des Guildes': ['Ouverture des étals', 'Négociation aux Comptoirs', 'Clôture du marché'],
  'Colloque des Sciences': ['Documents connus', 'Hypothèses et discussion', 'Projets du Collège'],
  'École de maître': ['Accueil des élèves', 'Exercice accompagné', 'Bilan avec le maître'],
  'Enquête de salon': ['Lecture du mandat', 'Examen des indices', 'Dénouement local'],
  Cérémonie: ['Accueil', 'Cérémonie', 'Congé'],
  Conclave: ['Ouverture du conclave', 'Délibérations', 'Clôture'],
  Expédition: ['Préparation', 'Expédition', 'Retour'],
  GN: ['Accueil des invités', 'Déroulement de la rencontre', 'Clôture'],
  'Format libre': ['Accueil', 'Rencontre', 'Clôture'],
}
// Le code historique reste inchangé dans les cartons déjà émis.
export const formatLabel = (kind: string) => kind === 'GN' ? 'Grandeur nature' : kind
export const formatChoices = Object.keys(formats).map((kind): [string, string] => [kind, formatLabel(kind)])
export const season = '/jeu/politique?vue=saison',
  fieldDesk = '/jeu/rencontres',
  fieldOffice = '/regie/rencontres'
export const eventUrl = (id: string, view = 'accueil') => fieldDesk + '?rencontre=' + id + '&vue=' + view
export const clock = (date: Date | string) =>
  new Intl.DateTimeFormat('fr-BE', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'Europe/Brussels',
  }).format(new Date(date))

/** Les parcours historiques de carnet, QR et propositions restent compatibles. */
export const meetingsHome = '/rencontres'
export const meetingsProposal = meetingsHome + '?vue=proposer'

export const encounterCategories = [
  { title: 'Vie de Maison et diplomatie', description: 'Un salon, un jardin ou une table suffisent pour donner vie aux décisions de l’Imperium.', types: [
    ['Conseil de Maison','Débattre, préparer les décisions et mandats de sa Maison.'],
    ['Banquet diplomatique','Recevoir des délégations, négocier et créer des alliances.'],
    ['Audience seigneuriale','Recevoir des requêtes ou présenter une délégation.'],
    ['Visite de courtoisie','Entretenir les liens entre personnages, même lors d’une petite rencontre.'],
  ] },
  { title: 'Réceptions et cérémonies', description: 'Faire des moments importants de la vie des personnages de véritables histoires partagées.', types: [
    ['Bal','Rencontrer les autres Maisons en costume, danser et échanger.'],
    ['Mariage','Célébrer une union et réunir les proches.'],
    ['Funérailles','Honorer un personnage disparu.'],
    ['Investiture','Mettre en scène un acte ou une dignité déjà reconnus.'],
    ['Réception des débutants','Accueillir les nouveaux personnages et leur présenter le jeu.'],
  ] },
  { title: 'Culture, métiers et savoirs', description: 'Les compétences des personnages prennent vie au cours de rencontres organisées par les joueurs.', types: [
    ['Salon littéraire','Lire, débattre et échanger autour des récits.'],
    ['Jardin des Arts','Exposer des œuvres et rencontrer leurs auteurs.'],
    ['Marché des Guildes','Proposer des services, négocier et passer commande.'],
    ['Colloque des Sciences','Comparer des observations et discuter des recherches.'],
    ['École de maître','Organiser une formation ou un exercice accompagné.'],
  ] },
  { title: 'Intrigues, foi et aventures', description: 'Une scène locale ou une aventure plus importante, préparée selon les règles de jeu et les conditions du lieu.', types: [
    ['Enquête de salon','Confronter des indices et résoudre une intrigue locale.'],
    ['Cérémonie','Faire vivre un rite, un hommage ou une tradition.'],
    ['Conclave','Réunir les membres habilités pour une délibération religieuse.'],
    ['Expédition','Réunir un équipage autour d’une mission d’exploration : une aventure collective préparée avec les outils du Nexus et la Régie.'],
  ] },
  { title: 'Autres formats', description: 'Outreciel encourage aussi les initiatives qui ne rentrent pas dans les formats précédents.', types: [
    ['GN','Proposer une rencontre grandeur nature plus structurée.'],
    ['Format libre','Imaginer votre propre rencontre, du rendez-vous informel à un projet original.'],
  ] },
] as const

/** Deux expériences de GN ; les types historiques restent les identifiants des cartons. */
export type EncounterMode = 'salon' | 'aventure'
export const encounterModeLabels: Record<EncounterMode,string> = {
  salon:'Rencontre de salon', aventure:'Rencontre d’aventure',
}
export const encounterModeChoices: Record<EncounterMode, [string,string][]> = {
  salon: formatChoices.filter(([kind])=>kind!=='Expédition'),
  aventure: formatChoices.filter(([kind])=>['Expédition','GN','Format libre'].includes(kind)),
}
export function encounterMode(value:unknown, kind?:string):EncounterMode {
  if((value==='salon'||value==='aventure')&&(!kind||validEncounterMode(value,kind)))return value
  return kind==='Expédition'||kind==='GN'?'aventure':'salon'
}
export function validEncounterMode(value:unknown,kind:string):value is EncounterMode {
  return (value==='salon'||value==='aventure')&&encounterModeChoices[value].some(([id])=>id===kind)
}
export const meetingAttendanceAura = 5
