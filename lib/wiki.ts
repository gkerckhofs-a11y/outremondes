import raw from '../data/wiki-competences.json'
import { catalogue, skills } from './catalogue'
import { one, requireThat, type Db } from './db'

const writersBySection: Record<string, readonly string[]> = {
  ESCRIME:['DUELLISTE_COUR','LAME_LIBRE'],
  BOTTES_ESCRIME:['DUELLISTE_COUR','LAME_LIBRE'],
  BALLET_DES_LAMES:['DUELLISTE_COUR','LAME_LIBRE','MENESTREL_ARTISTE'],
  HERALDIQUE: ['HERAUT'],
  ARCHIVES: ['CHERCHEUR_ARCHIVISTE'],
  ARTS: ['MENESTREL_ARTISTE'],
  CHRONIQUE: ['CHRONIQUEUR'],
  RECHERCHE: ['CHERCHEUR_ARCHIVISTE'],
  CARTOGRAPHIE: ['EXPLORATEUR'],
  PROTOCOLE: ['GARDIEN_CEREMONIALS'],
  THEOLOGIE: ['DESSERVANT'],
  CEREMONIAL: ['DESSERVANT'],
}

export const illustrationMandate = { role: 'illustrer', scope: 'arts' } as const
export const reservedWikiSkills = ['LAME_ENERGETIQUE', 'CHAMP_CHEVALERESQUE']

export const wikiSections = raw.map((row) => {
  const slug = row.id.toLowerCase().replaceAll('_', '-')
  const writers = writersBySection[row.id] ?? []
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
  const person = await one<{ profession: string | null }>(
    db,
    `SELECT p.profession FROM people p JOIN accounts a ON a.id=p.account
     WHERE p.account=$1 AND p.state='actif' AND a.verified AND NOT a.suspended`,
    [account],
  )
  const profession = person?.profession
  if (!profession) return new Set<string>()
  return new Set(wikiSections.filter((s) => s.writers.includes(profession)).map((s) => s.id))
}

export async function requireWikiProfession(db: Db, account: string, category: string) {
  const section = wikiByCategory.get(category)
  if (!section) return
  requireThat(
    (await wikiRights(db, account)).has(section.id),
    'métier_wiki',
    section.professions.length
      ? 'La rédaction de ces notices est réservée au métier « ' + section.professions.join(' » ou « ') + ' ».'
      : 'Cette rubrique est réservée à la lecture. Vous pouvez confier vos sources à une personne habilitée à les recueillir.',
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
