import raw from '../data/wiki-competences.json'
import { skills } from './catalogue'
import { one, requireThat, type Db } from './db'
import { knightAt } from './professional'

export const reservedWikiSkills = ['LAME_ENERGETIQUE', 'CHAMP_CHEVALERESQUE']
export const wikiSections = raw.map(row => {
  const slug = row.id.toLowerCase().replaceAll('_', '-')
  return {
    ...row, name: skills.get(row.id)!.name, slug,
    href: '/bibliotheque/wiki/' + slug,
    category: 'Wiki · ' + row.section,
    reserved: reservedWikiSkills.includes(row.id),
  }
})
export const wikiByCategory = new Map(wikiSections.map(s => [s.category, s]))
export async function wikiRights(db: Db, account: string) {
  const p = await one(db, `SELECT p.id,p.skills,k.chapter FROM pro_players p
    LEFT JOIN pro_knights k ON k.person=p.id WHERE p.account=$1`, [account])
  const ids = new Set<string>((p?.skills || []).filter((id: string) => !reservedWikiSkills.includes(id)))
  if (p?.chapter && await knightAt(db, p.id, p.chapter))
    for (const id of reservedWikiSkills) ids.add(id)
  return ids
}
export async function requireWikiSkill(db: Db, account: string, category: string) {
  const section = wikiByCategory.get(category)
  if (section) requireThat((await wikiRights(db, account)).has(section.id), 'compétence_wiki',
    'Cette rubrique demande ' + (section.reserved ? 'une dignité chevaleresque reconnue.' : 'la compétence « ' + section.name + ' ».'))
}
