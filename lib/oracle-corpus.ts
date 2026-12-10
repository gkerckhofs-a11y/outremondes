import { books, type Book } from './catalogue'
import { one, type Db } from './db'
import { searchForm } from './lecture'
import { publishedBookEditions } from './library-editions'
import { oraclePublicFacts } from './oracle-public-facts'
import { oracleFingerprint as hash, oracleManifest, oracleSection as section } from './oracle-manifest'
import { traditions } from './scriptures'
import { sacredLines, sacredLineHref, sacredReferenceKeys } from './sacred-edition'

export type OracleSource = { href: string; label: string; key?: string; fingerprint?: string; available?: boolean }
export type OracleAnswer = {
  title: string
  lines: string[]
  sources: OracleSource[]
  kind: 'simulation' | 'documentaire' | 'citation' | 'verset' | 'méditation' | 'synthèse' | 'inconnu' | 'aide'
  version: string
}

type Entry = { key: string; slug: string; heading: string; topics: string; sentences?: number; fromSentence?: number; perParagraph?: boolean }
const charter = (article: number, heading: string, topics: string, sentences?: number): Entry => ({
  key:'charte-'+article, slug:'monde-6', heading:`Article ${article} — ${heading}`, topics, sentences,
})
const entries: Entry[] = [
  charter(2,'L’autonomie des fiefs','administrer libre autonomie possession fief gouverner coutume',3),
  charter(3,'Solance','solance capitale siège commun appartient'),
  charter(8,'Des degrés de la noblesse','noblesse baron baronne duc duchesse comte électeur dignité devenir',4),
  charter(12,'Du serment féodal','hommage serment féodal vassal suzerain vassalité allégeance exiger service'),
  charter(14,'Des lignages et des successions','hérauts lignage union mariage adoption généalogie filiation héritage succession transfère transférer'),
  charter(15,'De l’élection','élection élu élit élire empereur impératrice couronne électeurs'),
  charter(19,'Du serment impérial',''),
  charter(20,'Des pouvoirs du souverain','empereur souverain pouvoirs prérogatives nomme exécute établir impôt volonté'),
  charter(24,'De la Chambre des Lords','chambre lords sénateurs sièges représentation'),
  charter(26,'De la Chambre des Guildes','chambre guildes corporations représentants sièges'),
  charter(29,'Du droit de proposition','proposer proposition soumettre pétition loi législation vote valeur'),
  // Les seuils de scrutin varient selon les politiques actives. Citer l’accord commun seul.
  { ...charter(31,'De la ratification commune','ratifier ratification adopter adoptée adoption loi chambres texte',2),fromSentence:2 },
  charter(36,'Du Chancelier','chancelier chancellerie registre lois publier'),
  charter(37,'Du Grand Argentier','argentier trésor recettes finances dettes'),
  charter(56,'De la Cour des Sceaux','cour sceaux procès jugement juges justice différend'),
  charter(64,'Des seuils','passeurs neutralité portes seuils anciens conquis conquête contrôle',3),
  {key:'metiers',slug:'regles-iii',heading:'Règle 7. Métiers, titres et fonctions',topics:'choisir métier profession différence titre fonction ban charge',sentences:4},
  {key:'explorateur',slug:'regles-iii',heading:'Explorateur',topics:'explorateur métier consiste expéditions cartographie notices',sentences:4},
  {key:'exploration-guildes',slug:'regles-iii',heading:'Règle 60. Ouvrir de nouveaux mondes',topics:'exploration nouveau préparer navigateur coopération expédition cartographe relevé',sentences:3},
  {key:'competences',slug:'regles-iii',heading:'Règle 12. Le principe des compétences',topics:'compétence apprentissage création reçoit reçois compétence complémentaire'},
  {key:'ressources',slug:'regles-iv',heading:'Règle 49. Les quatre ressources',topics:'ressources matières monnaie crédit vivres alliages nacre',sentences:4,perParagraph:true},
  {key:'rencontres',slug:'regles-vii',heading:'Règle 39. Les rencontres communautaires',topics:'organiser rencontre communautaire intrigue soirée gn grandeur nature',sentences:3},
  {key:'couronne-612',slug:'monde-2',heading:'598–612 et au-delà — Élian III Aelys, le Pacificateur',topics:''},
  {key:'fondation-maison',slug:'regles-ii',heading:'Règle 16. Fonder sa Maison',topics:'fonder fondation créer fondatrice fondateur maison',sentences:3},
  {key:'choix-metier',slug:'regles-i',heading:'Étape 4 — Choisir un métier',topics:'',sentences:4},
  {key:'chevalerie',slug:'regles-vi',heading:'Règle 26. La chevalerie',topics:'chevalier chevalière chevalerie adoubement adouber',sentences:4},
  {key:'lectures-souffle',slug:'monde-10',heading:'VIII. Des trois lectures',topics:'',sentences:3,perParagraph:true},
  {key:'nexus-origine',slug:'monde-10',heading:'V. Du Nexus',topics:'',sentences:4},
  {key:'nexus-oracle',slug:'monde-10',heading:'VII. De l’Oracle',topics:'oracle origine voix intelligence nexus'},
  {key:'nexus-souffle',slug:'monde-10',heading:'IX. Du retour au Souffle',topics:'aura retour souffle hériter reprend décès mort héritage défunt enfant revient'},
]

const ignored = new Set(('a au aux avec c ce ces comment dans d de des du elle en est et eux il ils j je l la le les leur lui m ma me mes moi mon n ne nos notre nous on ou par pas peux peut puis pour qu quand que quel quelle quelles quels qui quoi s sa se ses si sont sur t ta te tes toi ton tu un une vos votre vous y fait faire explique sert fonctionne role dois doit donne monde imperium outreciel jeu servent propres importe').split(' '))
export const normalizeOracleQuestion = (text: string) => searchForm(text)
  .replaceAll('æ','ae').replace(/[^a-z0-9]+/g,' ').trim()
  .replace(/\b(emperueur|empreur|empereure)\b/g,'empereur')
  .replace(/\bimperuim\b/g,'imperium')
  .replace(/\b(eren[n]|illyr|ilyrr|naeraa)\b/g,term=>({erenn:'eren',illyr:'ilyr',ilyrr:'ilyr',naeraa:'naera'})[term]!)

const normalize = normalizeOracleQuestion
const words = (text: string) => [...new Set(normalize(text).split(' ').filter(token => token.length>1 && !ignored.has(token)))]
const french = new Intl.Segmenter('fr',{granularity:'sentence'})
function passageLines(blocks: Book['body'], entry: Entry) {
  const start = entry.fromSentence ?? 0, limit = entry.sentences ?? 3
  return blocks.filter(([kind])=>kind==='p').flatMap(([,text]) => {
    const sentences = [...french.segment(text)].map(part => part.segment.trim()).filter(Boolean)
    return entry.perParagraph ? sentences.slice(0,1) : sentences
  }).slice(start,start+limit)
}

export async function oracleCorpus(db: Db) {
  const originals = await books()
  const published = await publishedBookEditions(db,originals)
  const passages = await oraclePublicFacts(db)
  const chronicle = published.find(book=>book.slug==='monde-2')
  const noticeTitle = 'Registre de la Couronne — Acte en vigueur'
  if (chronicle?.body.some(([kind,text])=>kind==='h' && text===noticeTitle)) {
    const notice = section(chronicle,noticeTitle)
    const review = await one(db,`SELECT 1 FROM canon_editions
      WHERE slug='monde-2' AND version=$1 AND state='publié' AND reviewer<>author`,[chronicle.edition])
    const [status, effective, act, extra] = notice?.blocks.map(([,text])=>text) ?? []
    const recognized = /^(?:(?:Couronne occupée|Régence reconnue) : [\p{L}\p{M}][\p{L}\p{M} .’'-]*|Couronne vacante\.|Empêchement constaté\.)$/u
    const checked = notice && review && !extra && notice.blocks.every(([kind])=>kind==='p') &&
      status?.length<=180 && recognized.test(status) &&
      /^Prise d’effet : .{1,100}$/u.test(effective ?? '') && /^Acte public : .{1,200}$/u.test(act ?? '')
    if (checked) {
      const key = 'couronne-acte', version = hash([chronicle.edition,notice.index,notice.blocks])
      passages.set(key,{topics:'',answer:{
        title:'Verset de la Couronne',lines:[status,effective,act],version,kind:'verset',
        sources:[{ key, fingerprint:version, label:chronicle.title+' · '+noticeTitle,
          href:'/bibliotheque/monde-2/p'+notice.index }],
      }})
    } else {
      passages.set('couronne-incertaine',{topics:'',answer:{
        title:'Verset de la couronne voilée',kind:'inconnu',version:hash([chronicle.edition,'couronne-incertaine']),sources:[],
        lines:['Les actes accessibles ne concordent point sur l’état de la Couronne.','La Chancellerie peut confirmer ce qui est reconnu.'],
      }})
    }
  }
  for (const entry of entries) {
    const original = originals.find(book => book.slug===entry.slug)
    const current = published.find(book => book.slug===entry.slug)
    const baseline = original && section(original,entry.heading)
    const live = current && section(current,entry.heading)
    if (!current || !baseline || !live || hash(baseline.blocks)!==hash(live.blocks)) continue
    const lines = passageLines(live.blocks,entry)
    const source = {
      key:entry.key, fingerprint:hash([entry.heading,live.blocks]),
      href:`/${current.category==='guide' ? 'regles' : 'bibliotheque'}/${entry.slug}/p${live.index}`,
      label:current.title+' · '+entry.heading,
    }
    const answer: OracleAnswer = {
      title:entry.heading, lines, sources:[source], kind:'documentaire',
      version:hash([source.fingerprint,lines]),
    }
    passages.set(entry.key,{ answer, topics:entry.topics })
  }
  for (const approved of await oracleManifest(db)) {
    const current = published.find(book=>book.slug===approved.slug && book.edition===approved.version)
    const live = current && section(current,approved.heading)
    if (!current || !live || live.fingerprint!==approved.fingerprint) continue
    const category = current.category==='guide' ? 'regles' : 'bibliotheque'
    const href = `/${category}/${current.slug}/p${live.index}`
    const curated = [...passages.values()].some(p=>p.answer.sources.some(s=>s.href===href))
    if (curated) continue
    const key = 'section-'+current.slug+'-'+hash(approved.heading).slice(0,20)
    const lines = passageLines(live.blocks,{key,slug:current.slug,heading:approved.heading,topics:''})
    const source = {key,href,label:current.title+' · '+approved.heading,fingerprint:live.fingerprint}
    passages.set(key,{topics:approved.heading,answer:{
      title:approved.heading,lines,sources:[source],kind:'documentaire',version:hash([approved.version,source,lines]),
    }})
  }
  const institutions = ['charte-20','charte-24','charte-26','charte-31'].map(key=>passages.get(key)?.answer)
  const confirmed = institutions.filter(entry=>entry!==undefined)
  if (confirmed.length===institutions.length) {
    const key = 'institutions-imperiales'
    const sources = confirmed.flatMap(entry=>entry.sources)
    const lines = confirmed.map(entry=>entry.lines[0])
    passages.set(key,{
      topics:'institutions gouvernement organisation fonctionnement structure gouverné présenter',
      answer:{title:'Les institutions de l’Imperium',lines,sources,kind:'documentaire',version:hash(confirmed.map(entry=>entry.version))},
    })
  }
  if (process.env.OUTRECIEL_V51_EDITORIAL==='1') {
    for (const verse of sacredLines()) {
      const key = 'ecriture-'+verse.id
      const source = {
        key, fingerprint:hash(verse.text), href:sacredLineHref(verse),
        label:(verse.tradition==='commun' ? 'Chants et prières des Trois Lampes'
          : verse.foundational ? 'Saintes Écritures du Souffle' : 'Écrits transmis du Souffle')+' · '+verse.reference,
      }
      passages.set(key,{topics:'',answer:{
        title:verse.reference,lines:[verse.text],sources:[source],kind:'citation',version:source.fingerprint,
      }})
    }
  }
  return passages
}

type Corpus = Awaited<ReturnType<typeof oracleCorpus>>

export function oracleMatch(corpus: Corpus, question: string) {
  const q = normalize(question)
  const [reference] = sacredReferenceKeys(q)
  if (reference) return 'ecriture-'+reference
  if (traditions.some(t=>q.split(' ').includes(t.id))) return
  const tokens = words(question)
  if (!tokens.length) return
  const matches = [...corpus].flatMap(([key,{topics}]) => {
    if (['atlas-','lexique-','acte-','commissaire-'].some(prefix=>key.startsWith(prefix))) return []
    if (key==='institutions-imperiales' && !/\b(imperium|imperial|imperiale|imperiaux|imperiales)\b/.test(q)) return []
    const vocabulary = words(topics)
    const matching = tokens.filter(token => vocabulary.includes(token) ||
      (token.length>3 && vocabulary.includes(token.endsWith('s') ? token.slice(0,-1) : token+'s')))
    return matching.length && matching.length*2>=tokens.length ? [{key,count:matching.length}] : []
  }).sort((a,b)=>b.count-a.count)
  if (matches[0] && matches[0].count!==matches[1]?.count) return matches[0].key
}
