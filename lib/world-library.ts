import { catalogue } from './catalogue'
import { searchForm } from './lecture'

export const worldShelves = [
  { title: 'Histoire et géographie', books: [
    ['monde-1', 'Suivre la Concorde, les guerres et les alliances jusqu’à l’an 612.'],
    ['monde-5', 'Situer les systèmes, les fiefs et les Portes du Ciel.'],
  ] },
  { title: 'Maisons, guildes et vie de cour', books: [
    ['monde-2', 'Reconnaître les six bannières, leurs origines, leurs alliances et leurs rivalités.'],
    ['monde-7', 'Connaître les corporations, leurs chartes, leurs métiers et leur Chambre.'],
    ['monde-6', 'Retrouver un droit, une dignité ou un article de la loi impériale.'],
    ['monde-9', 'Recevoir une délégation, placer ses invités ou célébrer une union.'],
  ] },
  { title: 'Croyances et ordres', books: [
    ['monde-3', 'Lire les paroles des trois prophètes et comprendre les rites.'],
    ['monde-4', 'Découvrir les quatre Ordres reconnus, leurs serments et l’adoubement.'],
    ['monde-8', 'Consulter ce que les archives publiques rapportent des ordres secrets.'],
  ] },
] as const

// These numbered passages are writings quoted inside chapters of the Livre du Souffle.
const embeddedWritings = new Set([
  'I. De ce qui nous est confié', 'II. De la parole donnée', 'III. De la garde sacrée',
  'IV. Du jugement', 'I. Le seuil', 'II. L’ouvrage', 'III. La métamorphose', 'IV. L’inconnu',
])
const ceremonyChapters = new Set([
  'Avant de franchir le seuil', 'Six Maisons, six façons de recevoir',
  'Placer un banquet et réparer un impair', 'La lame à la cour et la réparation de l’honneur',
  'La saison mondaine de l’Imperium', 'Six cours, six saisons', 'Le métier de recevoir',
  'Les ouvrages des hérauts',
])

const dynasticPeriods = new Set([
  'Les fondateurs et les bâtisseurs',
  'La couronne à l’épreuve des barons',
  'Les siècles des croisades et des sceaux',
  'Le réveil des confins',
])
const guildTrades = new Set([
  'Le négociant',
  'Le banquier et le prêteur',
  'Le courtier',
  'Le maître de dépôt',
  'Le chercheur',
  'L’ingénieur',
  'Le médecin',
  'Le cartographe et l’archiviste des Anciens',
  'Le ménestrel',
  'Le chroniqueur',
  'Le héraut et le généalogiste',
  'L’artiste et le maître des spectacles',
])
const outerCourtCustoms = new Set([
  'Aelys d’Astréa | L’audience aux deux voix',
  'Kryos de Kareth | La main qui a fait l’ouvrage',
  'Ordan d’Orvane | La carte tournée vers l’arrivant',
])

export function worldHeadingLevel(slug: string, title: string) {
  if (/^(?:Prologue|Épilogue|Annales|Titres et usages|(?:Première|Deuxième|Troisième) partie)/u.test(title)) return 1
  if (slug === 'monde-6') return /^(?:Titre [IVX]+ —|Les clauses originelles)/u.test(title) ? 2 : 3
  if (slug === 'monde-9') {
    if (ceremonyChapters.has(title)) return 1
    return outerCourtCustoms.has(title) ? 3 : 2
  }
  if (slug === 'monde-3' && (embeddedWritings.has(title) || /^(?:Première|Deuxième|Troisième|Quatrième) veille —/u.test(title))) return 3
  if (slug === 'monde-7' && guildTrades.has(title)) return 3
  if (/^[IVX]+(?: bis)?\. /u.test(title)) return 1
  if (slug === 'monde-2' && !title.startsWith('Maison ') && !dynasticPeriods.has(title)) return 3
  return 2
}

export function subjectBook(needle: string) {
  // A subject with its own heading in the reference volume takes precedence over an introductory mention.
  const ignored = /^(?:l |la |le |les |maison )/u
  const subject = needle.replace(ignored, '')
  if (houseSubjects.has(subject)) return 'monde-2'
  if (guildSubjects.has(subject)) return 'monde-7'
  if (faithSubjects.has(subject)) return 'monde-3'
  if (orderSubjects.has(subject)) return 'monde-4'
  return undefined
}
const houseSubjects = new Set(catalogue.houses.map((h) => searchForm(h.name)))
const guildSubjects = new Set([
  'guilde du commerce', 'guilde des sciences', 'guilde des arts', 'commerce', 'sciences', 'arts',
  'passeurs', 'explorateurs', 'artisans', 'chambre des guildes',
])
const faithSubjects = new Set(['naera', 'eren', 'ilyr', 'indicible'])
const orderSubjects = new Set(['ordre du reliquaire', 'ordre des veilleurs', 'ordre de l aube', 'ordre du seuil'])
