// Canonical headings rather than paragraph positions: an inserted passage must not
// silently move the heraldic device to a different institution.
export const bookInstitutions = {
  'monde-1': {
    'Le trône, les chambres et la Grande Charte': 'garde',
  },
  'monde-3': {
    'II. Naëra et la Première Parole': 'naera',
    'III. Éren et la Voie intérieure': 'eren',
    'IV. Ilyr et l’Ascension': 'ilyr',
    'La Paix des Trois Voix — An 369': 'trois-voix',
  },
  'monde-4': {
    'III. L’Ordre du Reliquaire': 'reliquaire',
    'IV. L’Ordre des Veilleurs': 'veilleurs',
    'V. L’Ordre de l’Aube': 'aube',
    'V bis. L’Ordre du Seuil': 'seuil',
  },
  'monde-6': {
    'Titre III — De la couronne élective': 'couronne',
    'Article 15 — De l’élection': 'college-electoral',
    'Article 24 — De la Chambre des Lords': 'lords',
    'Article 26 — De la Chambre des Guildes': 'chambre-guildes',
    'Titre V — Des charges et des biens communs': 'gouvernement',
    'Article 38 — Des autres officiers': 'garde',
    'Article 56 — De la Cour des Sceaux': 'cour-des-sceaux',
  },
  'monde-7': {
    'III. La Guilde du Commerce': 'commerce',
    'IV. La Guilde des Sciences': 'sciences',
    'Le médecin': 'medecine',
    'V. La Guilde des Arts': 'arts',
    'Les Passeurs': 'passeurs',
    'Les Explorateurs': 'explorateurs',
    'VII. La Chambre des Guildes': 'chambre-guildes',
  },
  'monde-9': {
    'Qui a préséance ce soir ?': 'honneurs',
  },
  'regles-iii': {
    'Grades et Garde impériale': 'garde',
  },
} as const satisfies Record<string,Record<string,string>>

const headings:Record<string,Record<string,string>> = bookInstitutions
export function bookInstitution(book:string,heading:string):string|undefined {
  const chapters = Object.hasOwn(headings,book) ? headings[book] : undefined
  return chapters && Object.hasOwn(chapters,heading) ? chapters[heading] : undefined
}
