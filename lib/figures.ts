export const families: Record<string, string[]> = {
  Bestiaire: [
    'Faucon',
    'Lion rampant',
    'Loup',
    'Cerf stellaire',
    'Serpent',
    'Aigle bicéphale',
    'Sanglier passant',
    'Ours rampant',
    'Cheval cabré',
    'Bélier passant',
    'Renard passant',
    'Cygne',
    'Corbeau',
    'Abeille',
  ],
  'Créatures fabuleuses': [
    'Griffon',
    'Dragon',
    'Licorne',
    'Phénix',
    'Hippocampe',
    'Salamandre',
    'Pégase',
  ],
  Astres: [
    'Comète',
    'Monde annelé',
    'Étoile',
    'Soleil',
    'Croissant',
    'Éclipse',
    'Foudre',
    'Astrolabe',
    'Sphère armillaire',
  ],
  Végétaux: [
    'Fleur',
    'Rose sidérale',
    'Feuille',
    'Sapin',
    'Trèfle',
    'Chêne arraché',
    'Gerbe de blé',
    'Chardon',
    'Grenade',
    'Branche d’olivier',
    'Pomme de pin',
  ],
  'Mer et navigation': [
    'Nautile céleste',
    'Nef solaire',
    'Ancre',
    'Poisson',
    'Dauphin',
    'Coquille Saint-Jacques',
  ],
  'Objets et signes': [
    'Épée',
    'Clef',
    'Cor de chasse',
    'Livre',
    'Roue',
    'Coupe',
    'Cloche',
    'Flambeau',
    'Sablier',
    'Balance',
    'Main appaumée',
    'Moucheture d’hermine',
  ],
  'Édifices et reliefs': [
    'Tour crénelée',
    'Château à trois tours',
    'Pont fortifié',
    'Porte fortifiée',
    'Herse',
    'Phare',
    'Mont',
  ],
}
export const charges = Object.values(families).flat()

// The saved identifiers also belong to older House compositions.
const names: Record<string, string> = {
  Fleur: 'Fleur de lis',
  Feuille: 'Feuille de chêne',
  Livre: 'Livre ouvert',
  Soleil: 'Soleil figuré',
  Croissant: 'Croissant de lune',
}
const aliases: Record<string, string> = {
  Fleur: 'fleur de lys lis lys',
  Clef: 'clé cle',
  Phénix: 'phoenix phœnix',
  Coupe: 'calice',
  'Nef solaire': 'navire vaisseau voilier',
  'Monde annelé': 'planète anneaux saturne',
  'Sphère armillaire': 'globe',
  Hippocampe: 'cheval marin',
  'Moucheture d’hermine': 'queue fourrure',
}
export const figureLabel = (name: string) => names[name] ?? name
export const familyOf = (name: string) =>
  Object.keys(families).find((key) => families[key].includes(name))!

function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
export function searchFigures(query: string) {
  const words = normalize(query).split(' ').filter(Boolean)
  return charges.filter((name) => {
    const terms = normalize([figureLabel(name), name, familyOf(name), aliases[name]].join(' '))
    return words.every((word) => terms.includes(word))
  })
}
export function figureUrl(name: string) {
  if (!charges.includes(name)) throw Error('Figure inconnue')
  return '/art/armorial/' + normalize(name).replaceAll(' ', '-') + '.svg'
}
export type Drawings = Record<string, string>
export function engravingPath(svg: string) {
  const outline = /<path\b[^>]*\bd="(M[0-9MLCZ .,-]+)"/.exec(svg)?.[1]
  if (!outline) throw Error('Gravure illisible')
  return outline
}
