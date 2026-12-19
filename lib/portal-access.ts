export const portalLinks = [
  ['/premiers-pas', 'Premiers pas'],
  ['/bibliotheque/mondes', 'Le Monde'],
  ['/regles', 'Règles'],
  ['/maisons', 'Maisons'],
  ['/atlas', 'Atlas'],
  ['/contact', 'Contact'],
] as const

const publicEntries = new Set([
  '', 'decouvrir', 'premiers-pas', 'lettre-intention', 'maisons', 'atlas', 'contact', 'aide', 'connexion', 'inscription',
  'confirmer-compte', 'mot-de-passe-oublie', 'nouveau-mot-de-passe',
  'conditions', 'confidentialite', 'securite', 'offres', 'abonnements',
])
// Lecture publique : liste fermée, jamais un préfixe de la bibliothèque entière.
export const publicWorldBook = (slug:string) => /^monde-[1-9]$/.test(slug)
const ruleBook = (slug:string) => /^regles-(?:i|ii|iii|iv|v|vi|vii)$/.test(slug)
const chapter = (slug?:string) => !slug || /^p\d+$/.test(slug)
export function publicPortalPath(path:string[]) {
  const [section='', id, sub] = path
  if(path.length>3)return false
  if(section==='bibliotheque') {
    if(id==='medecine')return path.length===2
    if(id==='confins')return !sub||['veuves','soleil','chiens','porte','main','naufrages','cendres','loups','lys','nacre','sentinelles','pacte'].includes(sub)
    if(id==='mondes')return !sub
    return !!id && publicWorldBook(id) && chapter(sub)
  }
  if(section==='regles') {
    if(!id)return !sub
    if(id==='piraterie')return !sub
    if(ruleBook(id))return chapter(sub)
    if(id==='numeros')return !sub || /^\d+$/.test(sub)
    if(['lexique','metiers','competences'].includes(id))return !sub || /^[\p{L}\p{N}_-]+$/u.test(sub)
    return false
  }
  if(section==='invitation')return !!id && !sub
  if(!publicEntries.has(section))return false
  if(section==='atlas')return !sub || id==='systemes'
  if(section==='maisons')return !sub
  return !id
}
