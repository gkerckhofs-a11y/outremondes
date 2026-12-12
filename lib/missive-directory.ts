export type MissiveContact = {
  account:string; name:string; house:string; houseName:string; title?:string|null
  profileId?:string|null; portrait?:string|null
}

// Only canonical built-in portraits or IDs of already-authorized images.
// Never turn an arbitrary sheet string into a URL or use a private image ID.
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
export function missivePortraitPath(id?:string|null) {
  if(!id)return null
  if(['duc','chevalier','emissaires'].includes(id))return '/art/'+id+'.webp'
  return uuid.test(id)?'/media/'+id:null
}
export function missiveProfileHref(id?:string|null) {
  return id && uuid.test(id)?'/personnages/'+id:null
}

export function normalizeContact(text:string) {
  return text.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr-BE').replace(/[’']/g,' ').trim()
}

export function filterMissiveContacts(contacts:MissiveContact[], query:string, house:string) {
  const tokens=normalizeContact(query).split(/\s+/).filter(Boolean)
  return contacts.filter(c=>(!house || c.house===house) &&
    tokens.every(token=>normalizeContact(c.name+' '+c.houseName+' '+(c.title||'')).includes(token)))
}
