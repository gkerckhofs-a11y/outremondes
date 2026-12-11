export type MissiveContact = { account:string; name:string; house:string; houseName:string; title?:string|null }

export function normalizeContact(text:string) {
  return text.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr-BE').replace(/[’']/g,' ').trim()
}

export function filterMissiveContacts(contacts:MissiveContact[], query:string, house:string) {
  const tokens=normalizeContact(query).split(/\s+/).filter(Boolean)
  return contacts.filter(c=>(!house || c.house===house) &&
    tokens.every(token=>normalizeContact(c.name+' '+c.houseName+' '+(c.title||'')).includes(token)))
}
