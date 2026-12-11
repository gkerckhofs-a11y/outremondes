export const portalLinks = [
  ['/', 'Accueil'],
  ['/decouvrir', 'Découvrir'],
  ['/maisons', 'Maisons'],
  ['/atlas', 'Atlas'],
  ['/contact', 'Contact'],
] as const

const publicEntries = new Set([
  '', 'decouvrir', 'lettre-intention', 'maisons', 'atlas', 'contact', 'aide', 'connexion', 'inscription',
  'confirmer-compte', 'mot-de-passe-oublie', 'nouveau-mot-de-passe',
  'conditions', 'confidentialite', 'securite', 'offres', 'abonnements',
])
export function publicPortalPath([section='', id, sub, extra]:string[]) {
  if(extra)return false
  if(section==='invitation')return !!id && !sub
  if(!publicEntries.has(section))return false
  if(section==='atlas')return !sub || id==='systemes'
  if(section==='maisons')return !sub
  return !id
}
