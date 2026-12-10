export const characterTabs = [
  ['identite', 'Identité'],
  ['nexus', 'Nexus'],
  ['patrimoine', 'Patrimoine'],
  ['carriere', 'Carrière'],
  ['dignites', 'Dignités'],
  ['lignage', 'Lignage'],
  ['chroniques', 'Chroniques'],
] as const

export type CharacterTab = (typeof characterTabs)[number][0]

export function characterTab(value?: string): CharacterTab {
  switch (value) {
    case 'nexus': case 'patrimoine': case 'chroniques': return value
    case 'competences': case 'carriere': return 'carriere'
    case 'titres': case 'dignites': return 'dignites'
    case 'famille': case 'lignage': return 'lignage'
    default: return 'identite'
  }
}

export function characterHref(tab: CharacterTab, view?: string) {
  const params = new URLSearchParams({ onglet: tab })
  if (view) params.set('vue', view)
  return '/personnage?' + params
}

export function characterContext(path: string, view?: string | null, origin?: string | null): CharacterTab | undefined {
  switch (path) {
    case '/jeu/possessions': return 'patrimoine'
    case '/jeu/intendance': return view === 'personnel' ? 'patrimoine' : undefined
    case '/jeu/metier': return 'carriere'
    case '/jeu/ateliers':
    case '/jeu/professions':
    case '/jeu/exploration':
    case '/jeu/voyages': return origin === 'personnage' ? 'carriere' : undefined
    case '/jeu/sante': return origin === 'personnage' ? 'identite' : undefined
  }
}

export function characterReturn(path: string, origin?: string | null): CharacterTab | undefined {
  if (origin !== 'personnage') return
  if (['/jeu/oracle','/bibliotheque/revelations','/bibliotheque/monde-10'].includes(path)) return 'nexus'
  if (path.startsWith('/regles/metiers/') || path.startsWith('/regles/competences/')) return 'carriere'
}
