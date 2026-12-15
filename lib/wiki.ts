import raw from '../data/wiki-competences.json'
import { catalogue, skills } from './catalogue'
import { one, requireThat, type Db } from './db'

export const illustrationMandate = { role: 'illustrer', scope: 'arts' } as const
export const reservedWikiSkills = ['LAME_ENERGETIQUE', 'CHAMP_CHEVALERESQUE']

export const wikiSections = raw.map((row) => {
  const slug = row.id.toLowerCase().replaceAll('_', '-')
  // Les métiers du catalogue sont des voies d’apprentissage, pas des ACL.
  const writers = catalogue.jobs.filter(j=>j.initial.includes(row.id)||j.options.includes(row.id)).map(j=>j.id)
  return {
    ...row,
    name: skills.get(row.id)!.name,
    slug,
    href: '/bibliotheque/wiki/' + slug,
    category: 'Wiki · ' + row.section,
    reserved: reservedWikiSkills.includes(row.id),
    writers,
    professions: catalogue.jobs.filter((job) => writers.includes(job.id)).map((job) => job.name),
  }
})

export function findWikiSections(term: string, titles: Map<string, string>) {
  const fold = (s: string) =>
    s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr')
  const query = fold(term)
  return wikiSections.filter((s) =>
    fold([s.name, s.section, titles.get(s.book), s.online, s.gn].join(' ')).includes(query),
  )
}

export const wikiByCategory = new Map(wikiSections.map((s) => [s.category, s]))

export async function wikiRights(db: Db, account: string) {
  const person = await one<{ skills: string[] }>(
    db,
    `SELECT p.skills FROM people p JOIN accounts a ON a.id=p.account
     WHERE p.account=$1 AND p.state='actif' AND a.verified AND NOT a.suspended`,
    [account],
  )
  return new Set(wikiSections.filter(s=>person?.skills.includes(s.id)).map(s=>s.id))
}

export async function requireWikiSkill(db: Db, account: string, category: string) {
  const section = wikiByCategory.get(category)
  if (!section) return
  requireThat(
    (await wikiRights(db, account)).has(section.id),
    'compétence_wiki',
    'La rédaction de ces notices exige la compétence « '+section.name+' ». Vous pouvez confier vos sources à un personnage habilité.',
  )
}

export async function canIllustrateWiki(db: Db, account: string): Promise<boolean> {
  return Boolean(
    await one(
      db,
      `SELECT 1 FROM people p JOIN accounts a ON a.id=p.account
       JOIN mandates m ON m.account=a.id AND m.role=$2 AND m.scope=$3
       WHERE a.id=$1 AND p.state='actif' AND a.verified AND NOT a.suspended`,
      [account, illustrationMandate.role, illustrationMandate.scope],
    ),
  )
}
