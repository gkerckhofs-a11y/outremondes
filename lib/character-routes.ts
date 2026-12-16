import { atlasSection } from './atlas-routes'
export const personalNavigation = [
  ['nexus','Mon Nexus'],['dignites','Ma légende'],['patrimoine','Patrimoine'],
  ['carriere','Carrière'],['mail','Correspondances']
] as const
export const personalLink=(id:typeof personalNavigation[number][0])=>id==='mail'?'/jeu/correspondances':characterHref(id)

export const characterTabs = [
  ['nexus', 'Mon Nexus'],
  ['patrimoine', 'Patrimoine'],
  ['carriere', 'Carrière'],
  ['dignites', 'Dignités'],
  ['lignage', 'Lignage'],
  ['chroniques', 'Chroniques'],
] as const

export type CharacterTab = (typeof characterTabs)[number][0] | 'identite' // old bookmarks and form destinations

export function characterTab(value?: string): CharacterTab {
  switch (value) {
    case 'nexus': case 'patrimoine': case 'chroniques': return value
    case 'competences': case 'carriere': return 'carriere'
    case 'titres': case 'dignites': return 'dignites'
    case 'famille': case 'lignage': return 'lignage'
    default: return 'nexus'
  }
}

export function characterHref(tab: CharacterTab, view?: string) {
  const params = new URLSearchParams({ onglet: tab==='identite'?'nexus':tab })
  if (view || tab==='identite') params.set('vue', view || 'parametres')
  return '/personnage?' + params
}

export function characterContext(path: string, view?: string | null, origin?: string | null): CharacterTab | undefined {
  if (atlasSection(path, view)) return undefined
  switch (path) {
    case '/jeu/possessions': return 'patrimoine'
    case '/jeu/intendance': return view === 'personnel' ? 'patrimoine' : undefined
    case '/jeu/metier': return 'carriere'
    case '/jeu/ateliers':
    case '/jeu/professions':
    case '/jeu/exploration':
    case '/jeu/voyages': return 'carriere'
    case '/jeu/ma-planete': case '/jeu/sante': case '/jeu/secrets': return 'nexus'
  }
}

export function characterReturn(path: string, origin?: string | null): CharacterTab | undefined {
  if (origin !== 'personnage') return
  if (['/jeu/oracle','/bibliotheque/revelations','/bibliotheque/monde-10'].includes(path)) return 'nexus'
  if (path.startsWith('/regles/metiers/') || path.startsWith('/regles/competences/')) return 'carriere'
}
