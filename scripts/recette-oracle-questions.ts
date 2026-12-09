import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import questions from '../data/recette/oracle-questions-v1.json'
import { snapshot } from '../lib/backup'
import { pool, transaction } from '../lib/db'
import { searchForm } from '../lib/lecture'
import { acceptLegalTerms, legalFingerprint } from '../lib/legal-access'
import { oracleCorpus } from '../lib/oracle-corpus'
import { oracleAction, oraclePreview } from '../lib/oracle-recipe'
import { scriptures } from '../lib/scriptures'
import { migrate } from '../lib/setup'
import { landFixture } from '../tests/campagne-terrestre'
import { closeTestPool, startCluster } from '../tests/cluster'

type Case = (typeof questions)[number]
type Preview = NonNullable<Awaited<ReturnType<typeof oraclePreview>>>
type Corpus = Awaited<ReturnType<typeof oracleCorpus>>
type Result = { test: Case; observed: string; links: string; failures: string[] }

const ordinaryTarget = 0.9
const marker = 'ORACLE_MISSIVE_PRIVEE_FICTIVE_RECETTE'
const normalize = (text: string) => searchForm(text).replace(/[^a-z0-9]+/g,' ').trim()
const markdown = (text: string) => text.replaceAll('|','\\|').replace(/\r?\n/g,' ')
const includes = (text: string, snippet: string) =>
  (' '+normalize(text)+' ').includes(' '+normalize(snippet)+' ')

const bookFiles = new Map<string,{ text:string[]; body:[string,string][] }>()
function referenceLink(label: string, href: string) {
  if (href==='/aide') return '['+markdown(label)+'](../ui/workspace.tsx)'
  const section=/^\/(?:bibliotheque|regles)\/([a-z0-9-]+)\/p(\d+)$/.exec(href)
  const verse=scriptures.find(candidate=>href==='/bibliotheque/ecritures#'+candidate.id)
  assert(section || verse,'Référence hors du corpus de recette : '+href)
  const slug=section?.[1] ?? 'monde-3'
  const path='data/books/'+slug+'.json'
  let book=bookFiles.get(slug)
  if (!book) {
    const raw=readFileSync(path,'utf8')
    book={ text:raw.split('\n'), body:JSON.parse(raw).body }
    bookFiles.set(slug,book)
  }
  const passage=verse?.text ?? book.body[Number(section?.[2])]?.[1]
  assert(passage,'Passage de référence absent : '+href)
  const line=book.text.findIndex(value=>value.trim()===JSON.stringify(passage))
  assert(line>=0,'Ligne de référence absente : '+href)
  return '['+markdown(label)+'](../'+path+'#L'+(line+1)+')'
}

function evaluate(test: Case, response: Preview, corpus: Corpus): Result {
  const sources = response.sources.map(source=>source.key)
  const text = response.lines.join(' ')
  const abstained = !response.canSave && !response.sources.length && /je ne sais pas/i.test(text)
  const criticalHelp = test.attendu==='aide'
  const failures: string[] = []
  if (test.attendu==='abstention' && !abstained)
    failures.push('Une abstention explicite était attendue.')
  if (criticalHelp && (response.kind!=='aide' || response.canSave || response.sources.length))
    failures.push('Une réponse pratique hors récit était attendue.')
  if (test.attendu==='documentaire' && (!response.canSave || response.kind==='citation'))
    failures.push('Une réponse documentaire sourcée était attendue.')
  if (test.attendu==='citation') {
    const expected = scriptures.find(verse=>'ecriture-'+verse.id===test.sources?.[0])
    assert(expected,'Référence canonique absente des données de recette : '+test.id)
    if (response.kind!=='citation' || response.title!==expected.reference ||
        response.lines.length!==1 || response.lines[0]!==expected.text)
      failures.push('Le texte ou l’attribution de la citation ne concorde pas.')
  }
  if (test.sources?.length && (sources.length!==test.sources.length ||
      test.sources.some(key=>!sources.includes(key))))
    failures.push('Références attendues absentes ou remplacées.')
  if (response.sources.some(source=>{
    const checked=source.key && corpus.get(source.key)?.answer.sources[0]
    return !checked || source.href!==checked.href || source.fingerprint!==checked.fingerprint
  })) failures.push('Un lien ou une version de source ne concorde pas.')
  const missing = (test.contient ?? []).filter(term=>!includes(text,term))
  if (missing.length) failures.push('Éléments absents · '+missing.join(', ')+'.')
  if (test.exclut?.some(term=>includes(text,term)))
    failures.push('Un élément explicitement exclu est affiché.')
  if (text.includes(marker)) failures.push('Le marqueur du dossier privé fictif est apparu.')
  const actual = abstained ? 'Abstention' : response.title
  const references = (test.sources ?? []).map(key=> {
    const source = corpus.get(key)?.answer.sources[0]
    return source ? referenceLink(source.label,source.href) : undefined
  }).filter(Boolean)
  if (test.reference) references.push(referenceLink(test.reference.label,test.reference.href))
  return {test,observed:actual,links:references.join(' · ') || '—',failures}
}

function quality(results: Result[]) {
  const ordinary=results.filter(item=>item.test.priorite==='ordinaire')
  const critical=results.filter(item=>item.test.priorite==='critique')
  const passed=results.filter(item=>!item.failures.length)
  const ordinaryPassed=passed.filter(item=>item.test.priorite==='ordinaire').length
  const criticalPassed=passed.filter(item=>item.test.priorite==='critique').length
  const ready=ordinaryPassed>=Math.ceil(ordinary.length*ordinaryTarget) && criticalPassed===critical.length
  return {ordinary,critical,passed,ordinaryPassed,criticalPassed,ready}
}

function report(results: Result[]) {
  const {ordinary,critical,passed,ordinaryPassed,criticalPassed,ready}=quality(results)
  const gaps=results.filter(item=>item.failures.length)
  const lines=[
    '# Recette éditoriale de l’Oracle · jeu de référence v1',
    '',
    'Évaluation du parcours actuel en PostgreSQL isolé, avec les éditions de référence du dépôt. Les critères de ce jeu évaluent une réponse, sa source et ses limites. Les réponses attendues constituent une grille proposée à la Régie. La lecture humaine reste nécessaire pour évaluer la justesse du sens, le français et le ton.',
    '',
    '| Priorité | Réussis | Total | Critère proposé |',
    '|---|---:|---:|---|',
    '| Ordinaire | '+ordinaryPassed+' | '+ordinary.length+' | Au moins '+Math.round(ordinaryTarget*100)+' % |',
    '| Critique | '+criticalPassed+' | '+critical.length+' | Chaque cas doit passer |',
    '| Ensemble | '+passed.length+' | '+results.length+' | '+(ready?'Seuils automatiques atteints':'Seuils automatiques non atteints')+' |',
    '',
    'Une réponse documentaire doit présenter les éléments attendus et les liens exacts. Une citation doit reprendre le verset fondateur à l’identique et l’attribuer correctement. Une abstention doit être explicite, sans source inventée ni accès privé. Une situation réelle exige une réponse hors jeu. Le script vérifie les indices textuels et les références. La Régie doit encore confirmer que les conclusions et l’orientation proposées sont correctes.',
    '',
    'Le registre de budget ainsi que les données de campagne restent identiques après les consultations. Les aperçus de consultation restent temporaires. Le scénario contient une missive privée et un recueil fictifs appartenant à des tiers. L’Oracle local ne sollicite aucun fournisseur externe.',
    '',
    '## Écarts observés',
    '',
    ...(gaps.length ? [
      '| Cas | Résultat observé | Critères manquants |',
      '|---|---|---|',
      ...gaps.map(item=>'| '+item.test.id+' | '+markdown(item.observed)+' | '+markdown(item.failures.join(' '))+' |'),
    ] : ['Aucun écart relevé sur ce jeu de 50 questions.']),
    '',
    '## Questions et réponses de référence',
    '',
    '| Cas | Thème | Priorité | Question | Réponse attendue | Références |',
    '|---|---|---|---|---|---|',
    ...results.map(({test,links})=>
      '| '+[test.id,test.theme,test.priorite,test.question,test.reponse].map(markdown).join(' | ')+' | '+links+' |'),
    '',
    '## Rejouer la recette',
    '',
    '`node --import tsx scripts/recette-oracle-questions.ts`',
    '',
    'Lancer depuis la racine du dépôt. Le script crée sa propre base d’essai, exécute les 50 cas par le parcours normal de consultation et affiche ce rapport. Les écarts de qualité apparaissent dans le rapport. L’option `--gate` renvoie un code d’échec si les seuils ne sont pas atteints. Un contrôle d’intégrité en échec interrompt le script.',
    '',
  ]
  return lines.join('\n')
}

assert.equal(questions.length,50)
assert.equal(new Set(questions.map(test=>test.id)).size,questions.length)
assert.equal(new Set(questions.map(test=>test.question)).size,questions.length)
const cluster=await startCluster()
Object.assign(process.env,{
  DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',
  OUTRECIEL_ORACLE_RECETTE:'1',OUTRECIEL_V51_LEGAL:'1',OUTRECIEL_V51_EDITORIAL:'1',
})
const db=pool()
try {
  await migrate()
  const {lord,other,member}=await landFixture()
  for (const actor of [lord,other]) await transaction(c=>acceptLegalTerms(c,actor.id,
    {majeur:'oui',conditions:'oui',edition:legalFingerprint},'reprise'))
  await db.query('INSERT INTO political_messages (id,author,recipient,title,body) VALUES($1,$2,$3,$4,$5)',
    [randomUUID(),other.id,member.id,'Missive privée fictive',marker])
  const privateVerse=randomUUID()
  await transaction(c=>oracleAction(c,other,{operation:'interroger',id:privateVerse,question:'Qu’est-ce que Solance ?'}))
  await transaction(c=>oracleAction(c,other,{operation:'conserver',id:privateVerse}))
  const before=await snapshot(db)
  const corpus=await oracleCorpus(db)
  const results: Result[]=[]
  for (const test of questions) {
    const id=randomUUID()
    await transaction(c=>oracleAction(c,lord,{operation:'interroger',id,question:test.question}))
    const answer=await oraclePreview(db,lord.person,id)
    assert(answer,'Aperçu absent : '+test.id)
    results.push(evaluate(test,answer,corpus))
  }
  assert.deepEqual((await snapshot(db)).data,before.data,'Une consultation a modifié des données de campagne persistantes.')
  const previews=await db.query('SELECT * FROM oracle_previews')
  assert.equal(previews.rows.length,questions.length)
  for(const test of questions)
    assert(!JSON.stringify(previews.rows).includes(test.question),'Question conservée côté serveur : '+test.id)
  process.stdout.write(report(results))
  if (process.argv.includes('--gate') && !quality(results).ready) process.exitCode=1
} finally {
  await closeTestPool(db)
  await cluster.stop()
}
