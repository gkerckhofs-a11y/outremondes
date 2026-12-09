import { createHash } from 'node:crypto'
import { books } from './catalogue'
import { field, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { accountLegalStatus, legalRecipe } from './legal-access'
import { searchForm } from './lecture'
import { member, uuid } from './politics'

export const oraclePath = '/jeu/oracle'
export const oracleQuestion = 'Comment fonctionne l’Imperium ?'

export async function oracleReader(db: Db, actor: Actor) {
  if (process.env.OUTRECIEL_ORACLE_RECETTE !== '1' || !legalRecipe()) return
  if (!await one(db, "SELECT 1 FROM campaign WHERE kind='test'")) return
  if (await accountLegalStatus(db, actor.id) !== 'admis') return
  const reader = await member(db, actor.id)
  if (reader && !await one(db, 'SELECT 1 FROM aura_death_recognitions WHERE person=$1', [reader.person])) return reader
}

const samples = {
  imperium: {
    prompts: [oracleQuestion, "Explique-moi le fonctionnement de l’Imperium"],
    title: 'Verset des deux Chambres',
    lines: [
      'L’Empereur représente l’Imperium et veille à l’exécution des lois.',
      'Les grandes Maisons ducales envoient leurs représentants à la Chambre des Lords.',
      'Les guildes reconnues envoient les leurs à la Chambre des Guildes.',
      'Pour devenir loi, un même texte doit recevoir l’accord des deux Chambres.',
    ],
    articles: [20, 24, 26, 31],
  },
  solance: {
    prompts: ['Qu’est-ce que Solance ?', 'À qui appartient Solance ?'],
    title: 'Verset de Solance',
    lines: [
      'Solance est le domaine commun de l’Imperium et le siège de ses institutions.',
      'Les officiers impériaux en administrent les affaires dans les limites de leurs mandats.',
    ],
    articles: [3],
  },
}
const noSample = {
  title: 'Le Nexus demeure silencieux',
  lines: ['Je ne sais pas. La recette de l’Oracle ne contient pas de réponse à cette question.'],
  sources: [],
}
type Source = { href: string; label: string }
type Answer = { title: string; lines: string[]; sources: Source[]; version: string }
type SavedVerse = Answer & { id: string; saved_at: Date }

function normalize(question: string) {
  return searchForm(question).replace(/[^a-z0-9]+/g, ' ').trim()
}

async function answer(key: string): Promise<Answer> {
  const sample = samples[key as keyof typeof samples]
  if (!sample) return { ...noSample, version:'inconnu' }
  const charter = (await books()).find(b => b.slug==='monde-6')
  if (!charter) return { ...noSample, version:'inconnu' }
  const citations = sample.articles.map(number => {
    const index = charter.body.findIndex(([kind, text]) => kind==='h' && text.startsWith(`Article ${number} —`))
    return { index, heading: charter.body[index]?.[1], paragraph: charter.body[index+1]?.[1] }
  })
  if (citations.some(c => c.index<0 || !c.paragraph)) return { ...noSample, version:'inconnu' }
  const sources = citations.map(c => ({ href: `/bibliotheque/monde-6/p${c.index}`, label: c.heading }))
  const version = createHash('sha256').update(JSON.stringify([sample.title,sample.lines,citations])).digest('hex')
  return { title:sample.title, lines:sample.lines, sources, version }
}

export function oracleRecueil(db: Db, person: string) {
  return rows<SavedVerse>(db,'SELECT * FROM oracle_verses WHERE person=$1 ORDER BY saved_at DESC,id', [person])
}

export async function oraclePreview(db: Db, person: string, id: string) {
  if (!uuid(id)) return
  const preview = await one(db, 'SELECT sample,version FROM oracle_previews WHERE id=$1 AND person=$2 AND expires_at>now()', [id,person])
  if (!preview) return
  const result = await answer(preview.sample)
  if (result.version === preview.version) return { ...result, canSave:result.version!=='inconnu' }
}

export async function oracleAction(db: Db, actor: Actor, f: Fields) {
  const reader = await oracleReader(db, actor)
  requireThat(reader,'accès','L’Oracle est réservé aux personnages actifs dont le compte est admis en recette.')
  const id = field(f,'id',36)
  requireThat(uuid(id),'oracle','Référence de verset invalide.')
  if (f.operation==='interroger') {
    const question = normalize(field(f,'question',1000))
    const sample = Object.entries(samples).find(([, v]) => v.prompts.some(prompt => normalize(prompt)===question))?.[0] ?? 'inconnu'
    const result = await answer(sample)
    await db.query('DELETE FROM oracle_previews WHERE expires_at<=now()')
    await db.query(`INSERT INTO oracle_previews(id,person,sample,version)
      SELECT $1,$2,$3,$4 WHERE NOT EXISTS(SELECT 1 FROM oracle_verses WHERE id=$1)
      ON CONFLICT(id) DO NOTHING`,[id,reader.person,sample,result.version])
    return oraclePath+'?verset='+id
  }
  if (f.operation==='conserver') {
    if (!await one(db,'SELECT 1 FROM oracle_verses WHERE id=$1 AND person=$2',[id,reader.person])) {
      const result = await oraclePreview(db,reader.person,id)
      requireThat(result?.canSave,'oracle','Ce verset est indisponible. Interrogez de nouveau l’Oracle.')
      await db.query(`INSERT INTO oracle_verses(id,person,version,title,lines,sources) VALUES($1,$2,$3,$4,$5,$6)`,
        [id,reader.person,result.version,result.title,JSON.stringify(result.lines),JSON.stringify(result.sources)])
      await db.query('DELETE FROM oracle_previews WHERE id=$1 AND person=$2',[id,reader.person])
    }
    return oraclePath+'?vue=versets'
  }
  requireThat(f.operation==='supprimer','oracle','Action inconnue.')
  await db.query('DELETE FROM oracle_verses WHERE id=$1 AND person=$2',[id,reader.person])
  return oraclePath+'?vue=versets'
}
