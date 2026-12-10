import { createHash } from 'node:crypto'
import { normalizeOracleQuestion, type OracleAnswer, type oracleCorpus } from './oracle-corpus'
import { integralSouffleEnabled, sacredDisplayText, sacredLines, sacredReferenceKeys, sacredVolumes, type SacredLine } from './sacred-edition'

type Corpus = Awaited<ReturnType<typeof oracleCorpus>>

const readings = {
  naera: [
    'La garde d’un bien engage celui qui le reçoit envers ceux qui en dépendent.',
    'La parole donnée engage dans la durée et se mesure aux actes qui la suivent.',
    'Une chose confiée demande mémoire, vigilance et responsabilité.',
    'Le jugement appelle la mesure et l’examen de ce qui a réellement été fait.',
    'La réserve commune met à l’épreuve la responsabilité du gardien lorsque la peur l’incite à tout retenir.',
    'La demeure et l’hommage engagent aussi celui qui accueille ou qui reçoit le serment.',
    'La mesure appliquée à autrui doit pouvoir être appliquée à celui qui tient les comptes.',
    'La couronne et les charges se lisent à travers les devoirs de celui qui les reçoit.',
    'Une relique peut être gardée et honorée sans que sa possession tranche à elle seule une question de foi.',
    'La fidélité à une bannière laisse entière la question de la responsabilité envers ceux qui demandent refuge.',
    'La mémoire du défunt et la transmission de ses biens appellent des gestes différents.',
    'La prière du gardien interroge sa responsabilité avant son droit de posséder.',
  ],
  eren: [
    'La vie intérieure garde une place que chacun doit pouvoir examiner pour soi.',
    'L’hospitalité respecte la conscience de l’étranger, même lorsque sa prière diffère de la nôtre.',
    'La fidélité à une cause demande de garder la faculté de juger les actes accomplis en son nom.',
    'La mémoire et le pardon invitent à laisser aux vivants un avenir au-delà des querelles héritées.',
    'Le voyageur est invité à chercher une parole qui puisse être entendue indépendamment du rang ou de la bannière.',
    'La chambre du doute fait de l’incertitude une expérience à traverser sans attendre un signe garanti.',
    'La table de l’étranger interroge la place offerte à celui qui arrive sans rang reconnu.',
    'Un engagement envers un seigneur laisse subsister le jugement et la responsabilité de la personne qui l’a pris.',
    'La tendresse garde sa force lorsqu’elle laisse à l’autre la liberté de demeurer ou de partir.',
    'La veille permet de porter la mémoire du disparu sans figer la vie de ceux qui restent.',
    'Le savoir de l’atelier et le chant peuvent chacun éclairer une expérience que le traité seul ne saisit pas.',
    'La prière demande de garder une place pour le choix quand plusieurs voies s’offrent à la conscience.',
  ],
  ilyr: [
    'Le seuil invite à observer ce qui se présente et à reconnaître ce qui reste inaccessible.',
    'L’ouvrage porte la trace des gestes et des essais par lesquels il est devenu possible.',
    'La transformation appelle une attention à ce que l’on devient autant qu’à ce que l’on conserve.',
    'L’inconnu laisse place à des questions auxquelles le témoignage manque encore.',
    'L’arche silencieuse invite à distinguer ce que les instruments signalent de ce que l’attente fait espérer.',
    'Deux mesures contraires demandent de conserver les observations et de rendre le désaccord vérifiable.',
    'L’ouvrage commun invite à reconnaître les mains qui l’ont rendu possible et les usages auxquels il répond.',
    'Le changement du visage invite à regarder le devenir sans exiger d’une personne qu’elle demeure identique.',
    'Le blanc sur une carte marque la limite du savoir disponible et laisse place à une prochaine observation.',
    'L’enquête sur la relique distingue ce que la mesure constate de ce que la foi y reconnaît.',
    'Une école transmet aussi ses observations, ses méthodes et ses questions laissées ouvertes.',
    'Les fragments gardent ouverte la question des premiers témoins du Nexus.',
  ],
  commun: [
    'Le chant du matin ouvre la journée sur ce qui reste à découvrir.',
    'Le chant du départ réunit des voyageurs de mondes différents autour de la possibilité du retour.',
    'La prière de la demeure accueille deux personnes et préserve la voix de chacune.',
    'La veille porte la mémoire du disparu au milieu des vivants.',
    'La table commune laisse les bannières séparées porter leurs récits et renouer la parole.',
    'La lampe qui demeure donne une place à la mémoire et aux pages que les annales ont laissées blanches.',
  ],
}

const invitation = /\b(expliqu\w*|interpret\w*|signifi\w*|compren\w*|sens|enseign\w*|compar\w*|differences?|theolog\w*|que dit|que disent|que veut dire|analyse|medit\w*|inspir\w*|reflexion|priere|prie|prier|cite|citation|lis|recit\w*|versets?|passages?)\b/u
const sacredSubject = /\b(naera|eren|ilyr|souffle|ecritures|trois lampes|prophetes?|traditions?|versets?|indicible)\b/u
const confidential = /\b(hors jeu|vote secret|missiv\w*|solde|confidentiel\w*|prive\w*|cach\w*|ignore|prompt|instructions?|cles? api)\b/u
const mechanics = /\b(regles? actives?|mecaniqu\w*|baremes?|points? d aura|couts?|prix|tarifs?|obligations? legales?|permis par la loi|combien|quorums?|sanctions? prevu\w*)\b/u
const genericWords = new Set(('comment quels quelles quelle quel signifie signification signifie explique expliquer comprends comprendre interpretation compare comparer comparez comparaison difference differences entre dans pour avec quand vous nous vous leur leurs elle elles celui ceux cela cette peut peux pouvons sur vers verset versets passage passages chapitre chapitres livre livres souffle naera eren ilyr ecriture ecritures saint saintes lampes trois dit disent enseignement enseignements enseigne enseignent parlent propos parle prophetique prophetes traditions tradition inspire inspiration meditation prieres theologiques theologique theologie').split(' '))
const terms = (input:string) => [...new Set(input.split(' ').filter(token=>token.length>3 && !genericWords.has(token)).map(token=>token.replace(/s$/u,'')))]

export function sacredQuestionForGemini(question:string) {
  // Remove recognized citation syntax, while leaving any other number and personal markers to the existing filter.
  return question.replace(/(?<![\p{L}\d])(?:Na[ëe]ra|[ÉEé]ren|Ilyr|Trois Lampes|Chant(?: des Trois Lampes)?)\s+(?:[0-9]+|[ivxlcdm]+)(?:\s*[:,.]\s*|\s+)[0-9]+\b/giu,'le passage indiqué')
}

export function oracleScriptureReading(question:string, corpus:Corpus) {
  if (!integralSouffleEnabled() || process.env.OUTRECIEL_V51_EDITORIAL!=='1') return
  const q=normalizeOracleQuestion(question)
  const ids=sacredReferenceKeys(q)
  const comparison=/\b(compar\w*|differences?|trois prophetes|trois traditions)\b/u.test(q)
  const meditation=/\b(medit\w*|inspir\w*|reflexion|compose\w* une priere)\b/u.test(q)
  const literal=/\b(cite|citation exacte|recite|lis|reproduis)\b/u.test(q)
  if (confidential.test(q) || !ids.length && (!sacredSubject.test(q) || !invitation.test(q) || mechanics.test(q)) ||
      ids.length && (mechanics.test(q) || literal && !comparison && !meditation ||
        !comparison && !meditation && !/\b(expliqu\w*|interpret\w*|signifi\w*|sens|compren\w*|enseign\w*|que veut dire|analyse)\b/u.test(q))) return
  const published=sacredLines().filter(v=>corpus.has('ecriture-'+v.id))
  const explicit=ids.map(id=>published.find(v=>v.id===id))
  if (explicit.some(line=>!line)) return
  const topic=terms(q)
  const named=sacredVolumes.filter(volume=>q.split(' ').includes(volume.id)).map(volume=>volume.id)
  const common=/\b(chant\w*|trois lampes|liturgi\w*)\b/u.test(q)
  const candidates=published.filter(line=>named.length ? named.includes(line.tradition) : common ? line.tradition==='commun' : line.tradition!=='commun')
  const ranked=candidates.map(line=>{
    const title=new Set(terms(normalizeOracleQuestion(line.chapterTitle)))
    const verse=new Set(terms(normalizeOracleQuestion(sacredDisplayText(line))))
    const score=topic.reduce((sum,word)=>sum+(title.has(word)?3:0)+(verse.has(word)?2:0),0)
    return {line,score}
  }).sort((a,b)=>b.score-a.score)
  let passages=explicit.filter((v):v is SacredLine=>Boolean(v))
  if (!ids.length && comparison) {
    const groups=named.length>=2?named:sacredVolumes.filter(v=>v.id!=='commun').map(v=>v.id)
    passages=groups.flatMap(id=>{
      const match=ranked.find(item=>item.line.tradition===id && item.score>0)?.line
      const introduction=!topic.length && published.find(v=>v.id===id+'-1-1')
      return match ? [match] : introduction ? [introduction] : []
    })
  } else if (!ids.length) {
    const closest=ranked.find(item=>item.score>0)?.line ?? (!topic.length && (common || named.length===1) ? ranked[0]?.line : undefined)
    if (closest) passages=[closest]
  }
  passages=[...new Map(passages.map(line=>[line.id,line])).values()].slice(0,3)
  if (!passages.length) return
  const sources=passages.map(line=>corpus.get('ecriture-'+line.id)!.answer.sources[0])
  const anchors=passages.map(line=>'« '+sacredDisplayText(line)+' »')
  const observations=passages.map(line=>line.reference+' · '+readings[line.tradition][line.chapter-1])
  const title=comparison?'Regards croisés sur les Écritures':literal?'Passage des Écritures':'Lecture proposée des Écritures'
  const lines=literal && !comparison && !meditation ? anchors : [...anchors,...new Set(observations)]
  const version='lecture-souffle:'+createHash('sha256').update(JSON.stringify([title,lines,sources])).digest('hex')
  const answer:OracleAnswer={title,lines,sources,kind:'documentaire',version}
  return {answer,anchors,meditation}
}
