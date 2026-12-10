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
