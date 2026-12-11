// Arborescence N2/N3 commune du Nexus. Les URL historiques restent les URL opérationnelles.
export type NavItem = { id: string; label: string; href: string; symbol?: string }
export type NavFlags = { oracle: boolean; scriptures?: boolean; pilot?: boolean; government?: boolean }
export type NavPlan = { label: string; title: string; items: NavItem[]; current: string; subLabel?: string; subItems?: NavItem[]; subCurrent?: string }
export const item = (id: string, label: string, href: string, symbol?: string): NavItem => ({ id, label, href, symbol })
const p = (view: string, extra = '') => '/jeu/politique?vue=' + view + extra
export const courtTabs = [
  item('accueil','Accueil','/jeu/vie-imperiale','⌂'),
  item('institutions','Institutions','/institutions','♜'),
  item('politique','Politique',p('lois'),'⚖'),
  item('cour','Vie de cour','/jeu/rumeurs','✦'),
  item('rencontres','Rencontres GN','/rencontres','◇'),
  item('carte','Carte stratégique','/carte','⌖'),
  item('actualites','Actualités','/actualite','≡'),
]
export const courtCollections = [
  { id: 'institutions', description: 'Couronne, Gouvernement, Maisons, dynasties, guildes et ordres.' },
  { id: 'politique', description: 'Chambres impériales, dossiers législatifs et débats.' },
  { id: 'cour', description: 'Rumeurs de la cour et ventes aux enchères.' },
  { id: 'rencontres', description: 'Saison mondaine, invitations, rencontres et inscriptions.' },
  { id: 'carte', description: 'Situation générale des mondes, territoires et forces de l’Imperium.' },
  { id: 'actualites', description: 'Chronique de l’Empire et Gazette impériale.' },
] as const
export function libraryTabs(flags: NavFlags): NavItem[] {
  return [
    item('accueil','Accueil','/bibliotheque','⌂'),
    item('monde','Le Monde','/bibliotheque/mondes','⌖'),
    item('regles','Les Règles','/regles','⚖'),
    item('encyclopedie','Encyclopédie','/bibliotheque/wiki','✦'),
    item('archives','Archives','/bibliotheque/lignages','≡'),
    ...(flags.oracle || flags.scriptures ? [item('oracle', flags.oracle ? 'L’Oracle' : 'Écrits sacrés', flags.oracle ? '/jeu/oracle' : '/bibliotheque/ecritures','✧')] : []),
  ]
}
export const libraryCollections = [
  { id: 'monde', description: 'Les Livres du Monde, les systèmes et les Portes du Ciel.', image: '/art/bibliotheque/atlas.webp' },
  { id: 'regles', description: 'Les sept guides, les règles par numéro et le lexique.' },
  { id: 'encyclopedie', description: 'Les métiers, les compétences, les notices et les articles.' },
  { id: 'archives', description: 'Les lignages, l’Armorial et les Complaintes.', image: '/art/bibliotheque/lignages.webp' },
  { id: 'oracle', description: 'Les textes sacrés et, selon vos droits, la consultation de l’Oracle et les Révélations.' },
] as const
const courtChildren = (tab: string, flags: NavFlags): NavItem[] => {
  switch(tab) {
    case 'institutions': return [
      item('annuaire','Guildes et ordres','/institutions'),
      item('couronne','Couronne','/institutions/couronne'),
      ...(flags.government ? [item('gouvernement','Gouvernement','/institutions/gouvernement')] : []),
      item('maisons','Maisons','/maisons'),
      item('dynasties','Dynasties','/jeu/casting'),
    ]
    case 'politique': return [
      item('lois','Dossiers législatifs',p('lois')),
      item('lords','Chambre des Lords',p('lois','&chambre=lords')),
      item('guildes','Chambre des Guildes',p('lois','&chambre=guildes')),
      item('agora','Agora',p('agora')),
    ]
    case 'cour': return [item('rumeurs','Rumeurs','/jeu/rumeurs'),item('encheres','Enchères','/jeu/encheres')]
    case 'rencontres': return [
      item('annonces','Annonces','/rencontres'),
      ...(flags.pilot ? [item('calendrier','Calendrier et inscriptions','/jeu/rencontres')] : []),
      item('saison','Saison mondaine et invitations',p('saison')),
    ]
    case 'carte': return [item('situation','Situation actuelle','/carte'),item('manoeuvres','Manœuvres','/carte/manoeuvres'),item('exercice','Exercice de Ronce','/decouvrir/campagne-de-ronce')]
    case 'actualites': return [item('chronique','Chronique impériale','/actualite'),item('gazette','Gazette','/gazette')]
    default: return []
  }
}
function libraryChildren(tab: string, flags: NavFlags): NavItem[] {
  switch(tab) {
    case 'monde': return [item('livres','Livres du Monde','/bibliotheque/mondes'),item('atlas','Atlas','/atlas'),item('reseau','Portes du Ciel','/atlas/reseau')]
    case 'regles': return [item('guides','Guides des règles','/regles'),item('index','Index des règles','/regles/numeros'),item('lexique','Lexique','/regles/lexique')]
    case 'encyclopedie': return [item('wiki','Encyclopédie des compétences','/bibliotheque/wiki'),item('metiers','Métiers','/regles/metiers'),item('competences','Compétences','/regles/competences'),item('articles','Articles du Monde','/bibliotheque/articles')]
    case 'archives': return [item('lignages','Lignages','/bibliotheque/lignages'),item('armorial','Armorial','/bibliotheque/armorial'),item('complaintes','Complaintes','/bibliotheque/complaintes')]
    case 'oracle': return [
      ...(flags.oracle ? [item('interroger','Interroger','/jeu/oracle'),item('recueil','Mon recueil','/jeu/oracle?vue=versets')] : []),
      ...(flags.scriptures ? [item('ecritures','Saintes Écritures','/bibliotheque/ecritures')] : []),
      ...(flags.oracle ? [item('revelations','Révélations publiées','/bibliotheque/revelations'),item('dossiers','Mes dossiers','/bibliotheque/revelations?vue=dossiers')] : []),
    ]
    default: return []
  }
}
type Query = { get: (name: string) => string | null }
export function sectionNavigation(section: string, path: string, q: Query, flags: NavFlags): NavPlan | undefined {
  const [, root, sub, child] = path.split('/')
  const view = q.get('vue')
  if (section === 'mail') {
    const current = q.get('onglet') || (root==='jeu' && sub==='politique' ? 'historique' : 'recues')
    const items = [item('recues','Reçues','/jeu/correspondances?onglet=recues'),item('envoyees','Envoyées','/jeu/correspondances?onglet=envoyees'),item('rediger','Écrire une missive','/jeu/correspondances?onglet=rediger'),item('bloques','Contacts bloqués','/jeu/correspondances?onglet=bloques')]
    if(current==='historique')items.push(item('historique','Historique','/jeu/correspondances?onglet=historique'))
    return { title: 'Correspondances', label: 'Boîte de correspondance', items, current }
  }
  if (section === 'court') {
    let current = 'accueil', subCurrent = ''
    if(root==='institutions' || root==='maisons' || root==='casting' || root==='jeu' && sub==='casting') {
      current='institutions'
      subCurrent=root==='maisons'?'maisons':root==='casting'||sub==='casting'?'dynasties':sub==='couronne'?'couronne':sub==='gouvernement'?'gouvernement':'annuaire'
    } else if(root==='jeu' && sub==='politique') {
      if(view==='saison'){current='rencontres';subCurrent='saison'}
      else {current='politique';subCurrent=view==='agora'?'agora':q.get('chambre')==='lords'?'lords':q.get('chambre')==='guildes'?'guildes':'lois'}
    } else if(root==='jeu' && ['rumeurs','encheres'].includes(sub)) {current='cour';subCurrent=sub}
    else if(root==='rencontres'||root==='jeu'&&sub==='rencontres'){current='rencontres';subCurrent=root==='rencontres'?'annonces':'calendrier'}
    else if(root==='carte'||root==='decouvrir'&&sub==='campagne-de-ronce'){current='carte';subCurrent=root==='decouvrir'?'exercice':sub==='manoeuvres'?'manoeuvres':'situation'}
    else if(root==='actualite'||root==='gazette'){current='actualites';subCurrent=root==='gazette'?'gazette':'chronique'}
    return {title:'Vie impériale', label:'Dans la Vie impériale',items:courtTabs,current,subLabel:'Dans cette rubrique impériale',subItems:courtChildren(current,flags),subCurrent}
  }
  if(section==='books') {
    let current='accueil', subCurrent=''
    if(root==='atlas'){current='monde';subCurrent=sub==='reseau'?'reseau':'atlas'}
    else if(root==='regles'){
      current=['metiers','competences'].includes(sub)?'encyclopedie':'regles'
      subCurrent=current==='encyclopedie'?sub:sub==='numeros'?'index':sub==='lexique'?'lexique':'guides'
    } else if(root==='maisons'&&child==='lignage'){current='archives';subCurrent='lignages'}
    else if(root==='jeu'&&sub==='oracle'){current='oracle';subCurrent=view==='versets'?'recueil':'interroger'}
    else if(root==='bibliotheque'){
      if(sub==='ecritures'||sub==='revelations'){current='oracle';subCurrent=sub==='ecritures'?'ecritures':view==='dossiers'||Boolean(q.get('dossier'))?'dossiers':'revelations'}
      else if(['lignages','armorial','complaintes'].includes(sub)){current='archives';subCurrent=sub}
      else if(sub==='articles'&&q.get('collection')==='complaintes'){current='archives';subCurrent='complaintes'}
      else if(['wiki','articles'].includes(sub)){current='encyclopedie';subCurrent=sub}
      else if(sub==='mondes'||sub?.startsWith('monde-')){current='monde';subCurrent='livres'}
      else if(sub==='contribuer'){current=q.get('collection')==='complaintes'?'archives':'encyclopedie';subCurrent=current==='archives'?'complaintes':'articles'}
    }
    const items = libraryTabs(flags)
    // An inaccessible route must never gain access merely by being named in the navigation.
    if(!items.some(x=>x.id===current))current='accueil'
    return {title:'Bibliothèque impériale',label:'Dans la Bibliothèque impériale',items,current,subLabel:current==='oracle'?'L’Oracle':'Dans cette collection',subItems:libraryChildren(current,flags),subCurrent}
  }
}
