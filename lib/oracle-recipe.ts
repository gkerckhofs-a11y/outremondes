import { oracleHelpAnswer, oracleHelpKey } from './oracle-help'
import { createHash } from 'node:crypto'
import { field, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { accountLegalStatus, legalRecipe } from './legal-access'
import { searchForm } from './lecture'
import { member, uuid } from './politics'
import { oracleCorpus, oracleMatch, type OracleAnswer } from './oracle-corpus'
import { oracleBudgetPolicy, runOracleBudgetAction } from './oracle-budget'

export const oraclePath = '/jeu/oracle'
export const oracleQuestion = 'Comment fonctionne l’Imperium ?'

export async function oracleEnabled(db: Db) {
  return process.env.OUTRECIEL_ORACLE_RECETTE==='1' && legalRecipe() &&
    Boolean(await one(db,"SELECT 1 FROM campaign WHERE kind='test'"))
}

export async function oracleBudgetAction(db: Db, actor: Actor, f: Fields) {
  requireThat(await oracleEnabled(db) && await accountLegalStatus(db,actor.id)==='admis',
    'oracle_budget','La Régie de l’Oracle est réservée à la recette.')
  await permit(db,actor,'régie')
  await runOracleBudgetAction(db,actor.id,f)
}

export async function oracleReader(db: Db, actor: Actor) {
  if (!await oracleEnabled(db) || await accountLegalStatus(db, actor.id) !== 'admis') return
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
  lines: ['Je ne sais pas. Je n’ai pas trouvé de passage suffisamment précis dans les textes de référence.'],
  sources: [],
}
type SavedVerse = OracleAnswer & { id: string; saved_at: Date }
type Corpus = Awaited<ReturnType<typeof oracleCorpus>>

function compiledAnswer(corpus: Corpus, key: string): OracleAnswer {
  const unknown = { ...noSample, version:'inconnu', kind:'documentaire' as const }
  if (Object.hasOwn(samples,key)) {
    const sample = samples[key as keyof typeof samples]
    const sources = sample.articles.map(number => corpus.get('charte-'+number)?.answer.sources[0])
    if (sources.some(source => !source)) return unknown
    const version = createHash('sha256').update(JSON.stringify([sample.title,sample.lines,sources])).digest('hex')
    return { title:sample.title, lines:sample.lines, sources:sources.filter(s=>s!==undefined), version, kind:'simulation' }
  }
  return corpus.get(key)?.answer ?? unknown
}

export function resolveOracleSources(corpus: Corpus, sources: OracleAnswer['sources']) {
  return sources.map(source => {
    if (!source.key) return source
    const current = corpus.get(source.key)?.answer.sources[0]
    return current && current.fingerprint===source.fingerprint ? current : { ...source, available:false }
  })
}

export function oracleTransmissible(answer: OracleAnswer) {
  return answer.sources.length>0 && answer.sources.every(source=>source.key && source.fingerprint && source.available!==false)
}

export async function oracleOwnedVerse(db: Db, actor: Actor, id: string) {
  if (!uuid(id)) return
  const reader = await oracleReader(db,actor)
  if (!reader) return
  const row = await one<SavedVerse>(db,'SELECT id,version,title,lines,sources,kind,saved_at FROM oracle_verses WHERE person=$1 AND id=$2',
    [reader.person,id])
  if (!row) return
  const {kind,version,title,lines} = row
  const verse = {kind,version,title,lines,sources:resolveOracleSources(await oracleCorpus(db),row.sources)}
  return oracleTransmissible(verse) ? verse : undefined
}

export async function oracleRecueil(db: Db, person: string) {
  const verses = await rows<SavedVerse>(db,'SELECT * FROM oracle_verses WHERE person=$1 ORDER BY saved_at DESC,id', [person])
  if (!verses.length) return verses
  const corpus = await oracleCorpus(db)
  return verses.map(verse => ({ ...verse, sources:resolveOracleSources(corpus,verse.sources) }))
}

export async function oraclePreview(db: Db, person: string, id: string) {
  if (!uuid(id)) return
  const preview = await one(db, 'SELECT sample,version FROM oracle_previews WHERE id=$1 AND person=$2 AND expires_at>now()', [id,person])
  if (!preview) return
  const result = oracleHelpAnswer(preview.sample) ?? compiledAnswer(await oracleCorpus(db),preview.sample)
  if (result.version === preview.version) return { ...result, canSave:result.kind!=='aide' && result.version!=='inconnu' }
}

export async function oracleAction(db: Db, actor: Actor, f: Fields) {
  const reader = await oracleReader(db, actor)
  requireThat(reader,'accès','L’Oracle est réservé aux personnages actifs dont le compte est admis en recette.')
  const id = field(f,'id',36)
  requireThat(uuid(id),'oracle','Référence de verset invalide.')
  if (f.operation==='interroger') {
    requireThat((await oracleBudgetPolicy(db)).mode!=='suspendue','oracle_budget','Les nouvelles consultations de l’Oracle sont suspendues.')
    const question = field(f,'question',1000)
    const helpKey = oracleHelpKey(question)
    let sample: string
    let result: OracleAnswer
    if (helpKey) {
      sample = helpKey
      result = oracleHelpAnswer(helpKey)!
    } else {
      const corpus = await oracleCorpus(db)
      const clean = (text: string) => searchForm(text).replace(/[?!.,]+/g,'').trim()
      sample = Object.entries(samples).find(([, v]) => v.prompts.some(prompt => clean(prompt)===clean(question)))?.[0] ??
        oracleMatch(corpus,question) ?? 'inconnu'
      result = compiledAnswer(corpus,sample)
    }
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
      await db.query(`INSERT INTO oracle_verses(id,person,version,title,lines,sources,kind) VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [id,reader.person,result.version,result.title,JSON.stringify(result.lines),JSON.stringify(result.sources),result.kind])
      await db.query('DELETE FROM oracle_previews WHERE id=$1 AND person=$2',[id,reader.person])
    }
    return oraclePath+'?vue=versets'
  }
  requireThat(f.operation==='supprimer','oracle','Action inconnue.')
  await db.query('DELETE FROM oracle_verses WHERE id=$1 AND person=$2',[id,reader.person])
  return oraclePath+'?vue=versets'
}
