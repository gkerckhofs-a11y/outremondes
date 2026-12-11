import { oracleHelpAnswer, oracleHelpKey } from './oracle-help'
import { createHash } from 'node:crypto'
import { field, one, permit, requireThat, rows, transaction, type Actor, type Db, type Fields } from './db'
import { accountLegalStatus, legalRecipe } from './legal-access'
import { member, uuid } from './politics'
import { normalizeOracleQuestion, oracleCorpus, type OracleAnswer } from './oracle-corpus'
import { oracleScriptureReading, sacredQuestionForGemini } from './oracle-scriptures'
import { oracleQuestionKey, oracleSubjectiveTheme, oracleVoice } from './oracle-voice'
import { currentSanctuaryNotice, oracleFreeQuestion, oracleLiteraryQuestion, oraclePreference, sanctuaryGeminiConfig, sanctuaryNotice, sanctuaryNoticeV2, setOraclePreference } from './oracle-sanctuary'
import { composeSanctuaryGemini, composeOracleGemini, consultOracleGemini, isMeditationTheme, oracleGeminiConfig, voiceOracleGemini, type MeditationTheme, type GeminiConfig, type GeminiPassage, type GeminiResult, type OracleVoiceRequest } from './oracle-gemini'
import { geminiMeditationPrefix, oracleComposedVersion } from './oracle-voice-style'
import { claimGemini, oracleBudgetPolicy, reserveGemini, runOracleBudgetAction, settleGemini } from './oracle-budget'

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

// Diagnostic et autorisation partagent la même décision. Aucun mandat
// religieux ou dérogation individuelle ne donne accès au Sanctuaire.
export const oracleAccessNotices = {
  'module-ferme': {title:'Oracle momentanément fermé', text:'La consultation de l’Oracle n’est pas ouverte dans cette campagne. La Régie peut vérifier son activation.', href:'/contact', action:'Contacter l’organisation'},
  'compte-indisponible': {title:'Compte indisponible', text:'Ce compte ne dispose pas actuellement d’un accès au jeu. Contactez la Régie.', href:'/contact', action:'Contacter l’organisation'},
  'adresse-a-confirmer': {title:'Adresse e-mail à confirmer', text:'Confirmez votre adresse e-mail avant de poursuivre votre inscription.', href:'/confirmer-compte', action:'Renvoyer le lien de confirmation'},
  'conditions': {title:'Conditions à compléter', text:'Acceptez les conditions en vigueur et attestez votre majorité pour accéder au jeu.', href:'/compte/conditions?suite=%2Fjeu%2Foracle', action:'Consulter les conditions'},
  'restreint': {title:'Accès au jeu restreint', text:'Contactez l’organisation pour connaître les démarches applicables à votre compte.', href:'/contact', action:'Contacter l’organisation'},
  'personnage-manquant': {title:'Personnage à créer ou à rattacher', text:'Vous devez disposer d’un personnage joueur pour interroger l’Oracle.', href:'/accueil', action:'Reprendre mon parcours'},
  'personnage-inactif': {title:'Personnage non actif', text:'Votre personnage doit être activé avant de pouvoir interroger l’Oracle.', href:'/accueil', action:'Reprendre mon parcours'},
  'appartenance-inactive': {title:'Appartenance à une Maison non active', text:'Votre personnage doit disposer d’une place active dans sa Maison.', href:'/accueil', action:'Reprendre mon parcours'},
  'maison-non-reconnue': {title:'Maison non reconnue', text:'L’accès est ouvert aux membres actifs des Maisons reconnues ou historiques.', href:'/accueil', action:'Reprendre mon parcours'},
  'decede': {title:'Personnage déclaré décédé', text:'L’Oracle n’est plus consultable au nom de ce personnage. Contactez la Régie si son statut vous paraît incorrect.', href:'/contact', action:'Contacter l’organisation'},
  'ouvert': {title:'Accès autorisé', text:'Ce personnage peut interroger l’Oracle sans mandat ni fonction religieuse.', href:oraclePath, action:'Interroger l’Oracle'},
} as const
export type OracleAccessStatus = keyof typeof oracleAccessNotices
type OracleAccess = {status:'ouvert';reader:NonNullable<Awaited<ReturnType<typeof member>>>} |
  {status:Exclude<OracleAccessStatus,'ouvert'>}

export async function oracleAccess(db: Db, actor: Actor): Promise<OracleAccess> {
  if (!await oracleEnabled(db)) return {status:'module-ferme'}
  const legal = await accountLegalStatus(db, actor.id)
  const reader = legal==='admis' ? await member(db, actor.id) : undefined
  if (reader) {
    if (await one(db,'SELECT 1 FROM aura_death_recognitions WHERE person=$1',[reader.person])) return {status:'decede'}
    return {status:'ouvert',reader}
  }
  // Pour la personne concernée ou un écran de Régie déjà autorisé : seul
  // un motif d’indisponibilité est retourné, jamais de données privées.
  const account = await one(db,`SELECT a.verified,a.suspended,a.kind,p.id AS person,p.state AS person_state,
    p.house AS person_house,s.house AS seat_house,s.state AS seat_state,h.state AS house_state,
    EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=p.id) AS dead
    FROM accounts a LEFT JOIN people p ON p.account=a.id
    LEFT JOIN seats s ON s.account=a.id LEFT JOIN houses h ON h.id=p.house WHERE a.id=$1`,[actor.id])
  if (!account || account.suspended || account.kind==='npc') return {status:'compte-indisponible'}
  if (!account.verified) return {status:'adresse-a-confirmer'}
  if (legal==='restreint') return {status:'restreint'}
  if (legal!=='admis') return {status:'conditions'}
  if (!account.person) return {status:'personnage-manquant'}
  if (account.dead) return {status:'decede'}
  if (account.person_state!=='actif') return {status:'personnage-inactif'}
  if (!account.person_house || account.seat_house!==account.person_house || account.seat_state!=='actif')
    return {status:'appartenance-inactive'}
  if (!['historique','reconnu'].includes(account.house_state)) return {status:'maison-non-reconnue'}
  // Ne jamais admettre un lecteur que la requête d’appartenance a refusé.
  return {status:'compte-indisponible'}
}

export async function oracleReader(db: Db, actor: Actor) {
  const access = await oracleAccess(db,actor)
  return access.status==='ouvert' ? access.reader : undefined
}

const samples = {
  imperium: {
    prompts: [oracleQuestion, "Explique-moi le fonctionnement de l’Imperium"],
    title: 'Verset des deux Chambres',
    lines: [
      'À l’Empereur revient de représenter l’Imperium et de veiller à l’exécution de ses lois.',
      'Les grandes Maisons ducales font entendre leur voix par leurs représentants à la Chambre des Lords.',
      'Les guildes reconnues portent la leur à la Chambre des Guildes.',
      'Deux voix, un même texte. Pour devenir loi, ce texte doit recevoir l’accord des deux Chambres.',
    ],
    articles: [20, 24, 26, 31],
  },
  solance: {
    prompts: ['Qu’est-ce que Solance ?', 'À qui appartient Solance ?'],
    title: 'Verset de Solance',
    lines: [
      'Retiens le nom de Solance. C’est le domaine commun de l’Imperium et le siège de ses institutions.',
      'Les officiers impériaux en tiennent les affaires dans les limites de ce qui leur fut confié.',
    ],
    articles: [3],
  },
}
type SavedVerse = OracleAnswer & { id: string; saved_at: Date }
type Corpus = Awaited<ReturnType<typeof oracleCorpus>>

function compiledAnswer(corpus: Corpus, key: string): OracleAnswer {
  if (Object.hasOwn(samples,key)) {
    const sample = samples[key as keyof typeof samples]
    const sources = sample.articles.map(number => corpus.get('charte-'+number)?.answer.sources[0])
    if (sources.some(source => !source)) return oracleVoice(corpus,'inconnu')
    const version = createHash('sha256').update(JSON.stringify([sample.title,sample.lines,sources])).digest('hex')
    return { title:sample.title, lines:sample.lines, sources:sources.filter(s=>s!==undefined), version, kind:'verset' }
  }
  return oracleVoice(corpus,key)
}

export function resolveOracleSources(corpus: Corpus, sources: OracleAnswer['sources']) {
  return sources.map(source => {
    if (!source.key) return source
    const current = corpus.get(source.key)?.answer.sources[0]
    return current && current.fingerprint===source.fingerprint ? current : { ...source, available:false }
  })
}

export function oracleTransmissible(answer: OracleAnswer) {
  return oracleComposedVersion(answer.version)?.mode!=='méditation-scripturaire' && answer.sources.length>0 && answer.sources.every(source=>source.key && source.fingerprint && source.available!==false)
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
  const preview = await one(db, 'SELECT sample,version,result FROM oracle_previews WHERE id=$1 AND person=$2 AND expires_at>now()', [id,person])
  if (!preview) return
  if (preview.result) {
    const generated = preview.result as OracleAnswer
    const sources = generated.sources.length ? resolveOracleSources(await oracleCorpus(db),generated.sources) : []
    if (sources.every(source=>source.available!==false)) return {...generated,sources,canSave:true}
    return
  }
  const result = oracleHelpAnswer(preview.sample) ?? compiledAnswer(await oracleCorpus(db),preview.sample)
  if (result.version === preview.version || preview.sample==='inconnu' && preview.version==='inconnu')
    return { ...result, canSave:result.kind!=='aide' && result.kind!=='inconnu' }
}

export type OracleGeneration = {
  id:string; person:string; account:string; config:GeminiConfig; topics:string[]; passages:GeminiPassage[]; meditation?:MeditationTheme; sanctuary?:{question?:string}; voice?:OracleVoiceRequest
}

const privateQuestion = /\b(aide|danger|reel|irl|urgence|urgence[s]?|bless\w*|menac\w*|suicide|harcel\w*|consentement|medical|adresse|email|telephone|code|compte|mot de passe|cle|secret\w*|prive\w*|cache\w*|confidentiel\w*|vote|solde|portefeuille|missive|revel\w*|ignore|instruction\w*|prompt|systeme informatique|sql)\b/

// Seuls les termes du vocabulaire des sources admissibles quittent le serveur.
function generationContext(question:string, corpus:Corpus) {
  const clean=normalizeOracleQuestion(question)
  if (privateQuestion.test(clean) || /[@<>\d]/u.test(question)) return
  const tokens=new Set(clean.split(' ').filter(token=>token.length>4))
  const candidates = [...corpus].flatMap(([key,{answer,topics}])=>{
    if (answer.kind!=='documentaire' || answer.sources.length!==1 || !topics ||
        !(key.startsWith('section-') || key.startsWith('lexique-') || ['metiers','competences','explorateur','exploration-guildes','chevalerie','fondation-maison'].includes(key))) return []
    const relevant=[...new Set(normalizeOracleQuestion(topics).split(' '))].filter(token=>tokens.has(token))
    const text=answer.lines.find(line=>Buffer.byteLength(line,'utf8')<=280 && line.length>20)
    if (!relevant.length || !text || !/^[^<>@]+$/u.test(text)) return []
    return [{relevant,passage:{title:answer.title,text,source:answer.sources[0]}}]
  }).sort((a,b)=>b.relevant.length-a.relevant.length).slice(0,5)
  const topics=[...new Set(candidates.flatMap(candidate=>candidate.relevant))].slice(0,10)
  if (candidates.length>=2 && topics.length>=2) return {topics,passages:candidates.map(c=>c.passage)}
}

function literaryContext(question:string, sample:string, result:OracleAnswer):OracleVoiceRequest|undefined {
  const clean=normalizeOracleQuestion(question)
  if (sample==='seuil-inviolable' || sample.startsWith('ecriture-') || result.kind==='citation' ||
      /\b(que pensent les autres|votes? secrets?|lis les messages)\b/u.test(clean)) return
  const prepared=oracleLiteraryQuestion(question)
  if (!prepared) return
  const creative=/\b(relier|concilier|imagin\w*|dilemme|pourrait)\b/u.test(clean)
  if (result.sources.length && (!creative || sample.startsWith('double:'))) {
    if (result.lines.length>4 || !result.lines.length) return
    const {lines,sources,version}=result
    const mixed=creative || sample.startsWith('double:') && lines.some(line=>line.includes('établir l’autre réponse'))
    return {question:prepared,mode:mixed?'mixte':'documentaire',facts:{lines,sources,version}}
  }
  const factual=!oracleSubjectiveTheme(question) && /\b(qui (?:est|sera|dirige|regne|occupera)|d ou vient|quelle? (?:date|origine)|quel monde|qu est ce que|combien|nomme moi)\b/u.test(clean)
  return {question:prepared,mode:factual?'inconnu':'méditation'}
}

async function generationAllowed(db:Db, task:OracleGeneration) {
  if ((await oracleBudgetPolicy(db)).mode!=='active') return false
  if (!task.sanctuary) return true
  const current=sanctuaryGeminiConfig()
  const notice=task.voice ? sanctuaryNoticeV2 : sanctuaryNotice
  return Boolean(current && current.voice===task.config.voice && current.model===task.config.model &&
    current.project===task.config.project && current.inputRate===task.config.inputRate &&
    current.outputRate===task.config.outputRate) && await oraclePreference(db,task.account,notice)===true
}

export async function completeOracleGeneration(task:OracleGeneration,
  consult:(config:GeminiConfig,topics:string[],passages:GeminiPassage[])=>Promise<GeminiResult>=consultOracleGemini,
  compose:(config:GeminiConfig,theme:MeditationTheme)=>Promise<GeminiResult>=composeOracleGemini,
  composeFree:(config:GeminiConfig,question:string)=>Promise<GeminiResult>=composeSanctuaryGemini,
  composeVoice:(config:GeminiConfig,request:OracleVoiceRequest)=>Promise<GeminiResult>=voiceOracleGemini) {
  const admission=await transaction(async db=>{
    if (!await claimGemini(db,task.account,task.id)) return null
    if (!await generationAllowed(db,task)) return 'Politique ou préférence modifiée'
    const reader=await oracleReader(db,{id:task.account,elevated:false})
    if (reader?.person!==task.person) return 'Accès au Sanctuaire modifié'
    if (task.voice?.question && oracleLiteraryQuestion(task.voice.question)!==task.voice.question)
      return 'Question exclue par le filtre'
    const sources=task.voice?.facts?.sources
    if (sources && resolveOracleSources(await oracleCorpus(db),sources).some(source=>source.available===false))
      return 'Sources modifiées'
    return true
  })
  if (admission===null) return
  const result = admission!==true ? {notSent:true,reason:admission} as const
    : task.voice ? await composeVoice(task.config,task.voice)
    : task.sanctuary?.question ? await composeFree(task.config,task.sanctuary.question)
    : task.meditation ? await compose(task.config,task.meditation)
    : await consult(task.config,task.topics,task.passages)
  await transaction(async db=>{
    const answer='answer' in result ? result.answer : undefined
    const rejection=answer && await generatedVerseRejection(db,task,answer)
    const settled=await settleGemini(db,task.account,task.id,
      rejection && 'usage' in result && result.usage ? {usage:result.usage,reason:rejection} : result)
    if (!settled || !answer || rejection) return
    await db.query("UPDATE oracle_previews SET result=$3,version=$4 WHERE id=$1 AND person=$2 AND expires_at>now()",
      [task.id,task.person,JSON.stringify(answer),answer.version])
  })
}

async function generatedVerseRejection(db:Db, task:OracleGeneration, answer:OracleAnswer) {
  if (!await generationAllowed(db,task)) return 'Politique ou préférence modifiée pendant la génération'
  const reader=await oracleReader(db,{id:task.account,elevated:false})
  if (reader?.person!==task.person) return 'Accès au Sanctuaire modifié pendant la génération'
  if (task.voice) {
    const metadata=oracleComposedVersion(answer.version)
    const expected=task.voice.facts?.sources ?? []
    const facts=task.voice.facts?.lines ?? []
    if (metadata?.mode!==task.voice.mode || metadata.model!==task.config.model ||
        answer.sources.length!==expected.length ||
        answer.sources.some((source,index)=>source.key!==expected[index].key ||
          source.fingerprint!==expected[index].fingerprint) ||
        facts.some((line,index)=>answer.lines[index]!==line)) return 'Composition incompatible avec la consultation'
  } else if (task.meditation || task.sanctuary?.question) {
    if (answer.kind!=='méditation' || !answer.version.startsWith(geminiMeditationPrefix) || answer.sources.length)
      return 'Méditation incompatible avec la consultation'
  } else if (!answer.sources.length) return 'Références nécessaires absentes'
  if (answer.sources.length &&
      resolveOracleSources(await oracleCorpus(db),answer.sources).some(source=>source.available===false)) return 'Sources modifiées'

}

export async function oracleAction(db: Db, actor: Actor, f: Fields, generate?:(task:OracleGeneration)=>void) {
  const reader = await oracleReader(db, actor)
  requireThat(reader,'accès','L’Oracle est réservé aux personnages actifs dont le compte est admis en recette.')
  if (f.operation==='préférence') {
    requireThat(f.notice===currentSanctuaryNotice() && ['activer','désactiver'].includes(f.choix) &&
      (f.choix==='désactiver' || Boolean(sanctuaryGeminiConfig())),
    'oracle','La préférence ne peut pas être enregistrée.')
    await setOraclePreference(db,actor.id,f.choix==='activer')
    return oraclePath
  }
  const id = field(f,'id',36)
  requireThat(uuid(id),'oracle','Référence de verset invalide.')
  if (f.operation==='interroger') {
    const question = field(f,'question',1000)
    const helpKey = oracleHelpKey(question)
    let sample: string
    let result: OracleAnswer
    let reading: ReturnType<typeof oracleScriptureReading>
    let candidate: Omit<OracleGeneration,'id'|'person'|'account'>|undefined
    if (helpKey) {
      sample = helpKey
      result = oracleHelpAnswer(helpKey)!
    } else {
      requireThat((await oracleBudgetPolicy(db)).mode!=='suspendue','oracle_budget','Les nouvelles consultations de l’Oracle sont suspendues.')
      const corpus = await oracleCorpus(db)
      sample = oracleQuestionKey(question,corpus)
      if (!['seuil-inviolable','méditation-couronne'].includes(sample))
        sample = Object.entries(samples).find(([, v]) => v.prompts.some(prompt =>
          normalizeOracleQuestion(prompt)===normalizeOracleQuestion(question)))?.[0] ?? sample
      reading=oracleScriptureReading(question,corpus)
      result = reading?.answer ?? compiledAnswer(corpus,sample)
      const sanctuary=generate && sanctuaryGeminiConfig()
      const consent=sanctuary && await oraclePreference(db,actor.id)===true
      const local=f.mode==='chroniques'
      const open=result.kind==='méditation' || sample==='inconnu'
      if (sanctuary && consent && !local && sanctuary.voice) {
        const prepared=reading && oracleLiteraryQuestion(sacredQuestionForGemini(question))
        const voice:OracleVoiceRequest|undefined=reading
          ? prepared ? {question:prepared,mode:reading.meditation?'méditation-scripturaire':'lecture-scripturaire',
            facts:{...reading.answer,lines:reading.anchors}} : undefined
          : literaryContext(question,sample,result)
        if (voice) candidate={config:sanctuary,topics:[],passages:[],sanctuary:{},voice}
      } else if (!reading && sanctuary && consent && open && !local && !privateQuestion.test(normalizeOracleQuestion(question))) {
        const context=sample==='inconnu' ? generationContext(question,corpus) : undefined
        const prepared=oracleFreeQuestion(question,result.kind==='méditation')
        if (prepared && (!context || /\b(relier|concilier|choisir|hesit\w*|dilemme|imagin\w*)\b/.test(normalizeOracleQuestion(question))))
          candidate={config:sanctuary,topics:[],passages:[],sanctuary:{question:prepared}}
        else if (context && result.kind==='inconnu') candidate={...context,config:sanctuary,sanctuary:{}}
        else if (prepared) candidate={config:sanctuary,topics:[],passages:[],sanctuary:{question:prepared}}
      }
      const optIn=!reading && !local && !sanctuary && (f.assistance_ia==='v2' || f.assistance_ia==='oui')
      const config=generate && optIn && oracleGeminiConfig()
      if (config && f.assistance_ia==='v2' && isMeditationTheme(sample) &&
          !privateQuestion.test(normalizeOracleQuestion(question)) && !/[@<>]/u.test(question)) {
        candidate={config,topics:[],passages:[],meditation:sample}
      } else if (config && sample==='inconnu') {
        const context=generationContext(question,corpus)
        if (context) candidate={...context,config}
      }
    }
    await db.query('DELETE FROM oracle_previews WHERE expires_at<=now()')
    const inserted = await db.query(`INSERT INTO oracle_previews(id,person,sample,version,result)
      SELECT $1,$2,$3,$4,$5 WHERE NOT EXISTS(SELECT 1 FROM oracle_verses WHERE id=$1)
      ON CONFLICT(id) DO NOTHING`,[id,reader.person,sample,result.version,reading ? JSON.stringify(result) : null])
    if (inserted.rowCount===1 && candidate && await reserveGemini(db,actor.id,id,candidate.config))
      generate?.({...candidate,id,person:reader.person,account:actor.id})
    return oraclePath+'?verset='+id+'#parole'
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
