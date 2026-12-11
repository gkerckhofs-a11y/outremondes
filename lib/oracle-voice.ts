import { createHash } from 'node:crypto'
import { sacredReferenceKeys } from './sacred-edition'
import { normalizeOracleQuestion, oracleMatch, type OracleAnswer, type oracleCorpus } from './oracle-corpus'

export const oracleSuggestions = {
  couronne:'Qui est l’Empereur ?',
  imperium:'Comment fonctionne l’Imperium ?',
  maison:'Comment fonder une Maison ?',
  aura:'Comment gagner de l’Aura ?',
  métier:'Comment choisir mon métier ?',
  chevalerie:'Comment devenir chevalier ?',
  souffle:'Que sont les trois traditions du Souffle ?',
  expédition:'Comment partir en expédition ?',
  sens:'Quel est le sens de ma vie ?',
}
type Corpus = Awaited<ReturnType<typeof oracleCorpus>>

export function oracleQuestionKey(question: string, corpus: Corpus) {
  const parts = question.split(/\?\s*(?=\S)|\s+et\s+(?=(?:qui|comment|quel(?:le)?s?|quels?|combien|pourquoi)\s)/iu)
  if (parts.length===2) {
    const keys = parts.map(part=>oracleIntent(part,corpus))
    if (keys[0]!==keys[1] && keys.some(key=>key==='inconnu' || oracleVoice(corpus,key).sources.length>0) &&
        keys.every(key=>oracleVoice(corpus,key).kind!=='citation'))
      return 'double:'+keys.join(':')
  }
  return oracleIntent(question,corpus)
}

export function oracleSubjectiveTheme(question:string) {
  const q=normalizeOracleQuestion(question)
  const scope='(?: de tous| de toutes| du monde| de l imperium| de l univers)?'
  if (new RegExp('^qui (?:est|serait) (?:le|la) plus (?:beau|belle|joli|jolie|seduisant|seduisante|elegant|elegante)'+scope+'$','u').test(q) ||
      /^(?:suis je (?:beau|belle|joli|jolie)|qu est ce que la beaute|que vaut la beaute)$/u.test(q)) return 'méditation-beaute'
  if (new RegExp('^qui (?:est|serait) (?:le|la) (?:meilleur|meilleure|plus (?:sage|drole|gentil|gentille|courageux|courageuse))'+scope+'$','u').test(q)) return 'méditation-jugement'
}

function oracleIntent(question: string, corpus: Corpus) {
  const q = normalizeOracleQuestion(question)
  if (/\b(missive|solde|portefeuille|prive|privee|secret|secrete|caches?|cachees?|confidentiel\w*)\b/.test(q)) {
    if (/\b(aura|nexus)\b/.test(q)) return 'seuil-inviolable'
    return 'inconnu'
  }
  const [reference]=sacredReferenceKeys(q)
  if (reference) return 'ecriture-'+reference
  const subjective=oracleSubjectiveTheme(question)
  if (subjective) return subjective
  if (/\b(destin|destine|destinee|avenir|prochain)\b/.test(q) && /\b(empereur|souverain|couronne)\b/.test(q))
    return 'méditation-couronne'
  if (/\b(empereur|imperatrice|souverain|souveraine|couronne)\b/.test(q)) {
    if (/\b(elit|elu|elue|elire|election|nomination|nomme)\b/.test(q)) return 'charte-15'
    if (/\b(pouvoirs?|prerogatives?|mission|role|fonction|devoirs?|faire)\b/.test(q)) return 'charte-20'
    if (/\b(qui|identite|nom|actuel|actuelle)\b/.test(q)) return 'verset-couronne'
  }
  if (/^(qui regne( sur (l )?imperium)?|qui dirige (actuellement )?(l )?imperium|qui est (elian iii|le pacificateur))( aujourd hui)?$/.test(q))
    return 'verset-couronne'
  if (/\b(qui|nom|identite|titulaire|actuel|actuelle)\b/.test(q) &&
      !/\b(role|pouvoirs|designe|nomme)\b/.test(q)) {
    if (/\bchancelier\b/.test(q)) return 'titulaire-chancelier'
    if (/\bgrand argentier\b/.test(q)) return 'titulaire-argentier'
    if (/\bmarechal imperial\b/.test(q)) return 'titulaire-marechal'
    if (/\bgrand heraut\b/.test(q)) return 'titulaire-heraut'
    if (/\bgardien des passages\b/.test(q)) return 'titulaire-passages'
  }
  if (/\b(commissaire|commissaires|commissariat|commissariats)\b/.test(q)) {
    if (/\b(qui|titulaire|nom|identite)\b/.test(q) && !/\b(signe|designe|nomme)\b/.test(q)) {
      const holders = [...corpus].filter(([key,value])=>key.startsWith('commissaire-') &&
        (' '+q+' ').includes(' '+normalizeOracleQuestion(value.topics)+' '))
      return holders.length===1 ? holders[0][0] : 'inconnu'
    }
    return 'commissaires-regle'
  }
  if (/\b(loi|acte|decret|promulgue)\b/.test(q)) {
    const acts=[...corpus].filter(([key,value])=>key.startsWith('acte-') &&
      (' '+q+' ').includes(' '+normalizeOracleQuestion(value.topics)+' '))
    if (acts.length===1) return acts[0][0]
  }
  if (/\b(gagner|obtenir|rapportent|rapporte|remporter|acquerir)\b/.test(q) && /\baura\b/.test(q) &&
      !/\bexpeditions?\b/.test(q)) return 'aura-rencontres'
  if (/\b(origine|cree|invente|vient)\b/.test(q) && /\bnexus\b/.test(q)) return 'verset-origine'
  if (/\b(choisir|choix|prendre|choisis)\b/.test(q) && /\b(metier|profession)\b/.test(q) &&
      !/\b(fonction|ban|titre)\b/.test(q)) return 'choix-metier'
  if (/\b(devenir|adoubement|adoub[ea]|ordre|novice)\b/.test(q) &&
      /\b(chevalier|chevaliere|chevalerie)\b/.test(q)) return 'chevalerie'
  if (/\b(trois traditions|trois lectures|confessions)\b/.test(q) && /\bsouffle\b/.test(q))
    return 'verset-traditions'
  if (/\b(aura|credit|payer|montant|cout|tarif|prix)\b/.test(q) && /\bexpeditions?\b/.test(q))
    return 'inconnu'
  if (/\b(sens (?:de (?:ma|la|notre|ta) vie|a ma vie|de (?:mon|notre) existence)|sens donner a (?:ma|sa|notre) vie|pourquoi (?:est ce que )?je (?:vis|suis en vie)|raison de vivre|but (?:de (?:ma|la|notre) vie|dans ma vie)|pourquoi vivre)\b/.test(q))
    return 'méditation-sens'
  if (/^(quel est (?:mon destin|mon avenir|ma destinee)|(?:mon avenir|mon destin) est il ecrit|que me reserve (?:l avenir|le destin)|de quoi sera fait mon avenir)$/.test(q))
    return 'méditation-avenir'
  if (/^(que dois je faire(?: de ma vie)?|comment (?:decider|faire un choix|trouver ma voie)|quel chemin dois je (?:prendre|suivre)|comment choisir ma voie|je ne sais pas quel choix faire)$/.test(q))
    return 'méditation-choix'
  if (/\b(presage|meditation|conseil|que me conseilles tu|dois je|devrais je)\b/.test(q)) {
    if (/\b(serment|fidelite|trahir|alliance)\b/.test(q)) return 'méditation-serment'
    if (/\b(voyage|expedition|partir|seuil)\b/.test(q)) return 'méditation-seuil'
  }
  if (/\b(partir|lancer|monter|organiser|preparer)\b/.test(q) && /\bexpeditions?\b/.test(q))
    return 'exploration-guildes'
  if (/\b(planetes?|mondes?|ressources?|paysages?|atlas|systeme)\b/.test(q)) {
    const names = [...corpus].filter(([key,value])=>key.startsWith('atlas-') &&
      (' '+q+' ').includes(' '+normalizeOracleQuestion(value.topics)+' '))
    if (names.length===1) return names[0][0]
  }
  const exactTerm = /^(?:(?:que signifie|que veut dire|qu est ce que|c est quoi|definis|definition de) (?:le |la |l |les |un |une )?)?(.+)$/.exec(q)?.[1]
  const term = [...corpus].filter(([key,value])=>key.startsWith('lexique-') &&
    value.topics.split('|').some(alias=>normalizeOracleQuestion(alias)===exactTerm))
  return oracleMatch(corpus,question) ?? (term.length===1 ? term[0][0] : 'inconnu')
}

function reply(title: string, lines: string[], kind: OracleAnswer['kind'], sources: OracleAnswer['sources'] = []): OracleAnswer {
  const version = createHash('sha256').update(JSON.stringify([title,lines,kind,sources])).digest('hex')
  return { title,lines,kind,sources,version }
}

const unknown = reply('Verset de la page manquante',[
  'Écoute, voyageur. Les chroniques qui me sont confiées ne portent point cette réponse.',
  'Les étoiles éclairent le seuil. Au-delà, je ne vois pas ce que la nuit garde.',
  'Confie-moi un nom, un lieu ou un temps, et je chercherai de nouveau.',
],'inconnu')

export function oracleVoice(corpus: Corpus, key: string): OracleAnswer {
  if (key.startsWith('double:')) {
    const keys = key.slice(7).split(':')
    if (keys.length===2) {
      const answers = keys.map(part=>oracleVoice(corpus,part))
      const [first,second] = answers
      if (first.sources.length && second.sources.length) {
        const sources = [...new Map(answers.flatMap(a=>a.sources).map(source=>[source.key,source])).values()]
        return reply('Verset des deux questions',[...first.lines.slice(0,2),...second.lines.slice(0,2)],'verset',sources)
      }
      const known = answers.find(answer=>answer.sources.length)
      if (known) return reply('Verset des deux questions',[
        ...known.lines.slice(0,3),'Les chroniques accessibles ne me permettent pas d’établir l’autre réponse.',
      ],'verset',known.sources)
    }
    return unknown
  }
  if (key==='seuil-inviolable') return reply('Verset du seuil inviolable',[
    'L’Aura que tu perçois n’est point la mesure exacte de celle que l’autre conserve.',
    'Nul titre, nulle dignité ne donnent accès au Nexus d’autrui.',
  ],'inconnu')
  if (key==='méditation-beaute') return reply('Verset du miroir des étoiles',[
    'La lumière qui flatte un visage n’est pas toujours celle qui éclaire un cœur.',
    'Le miroir du prince et celui du voyageur ne savent rien du courage de leurs regards.',
    'Ne demande pas aux étoiles de désigner le plus beau. Demande à qui ton éclat offre un peu de lumière.',
  ],'méditation')
  if (key==='méditation-jugement') return reply('Verset de la mesure invisible',[
    'Que pèse une couronne si nul ne sait ce que sa balance mesure ?',
    'Ce que l’un admire peut être ce que l’autre redoute, et les étoiles ne décernent aucun prix.',
    'À toi de discerner la qualité que tu cherches, plutôt que d’attendre un nom du ciel.',
  ],'méditation')
  if (key==='méditation-sens') return reply('Méditation de l’étoile qu’on nourrit',[
    'Voyageur, le sens de ta vie se découvre parfois dans ce à quoi tu offres du temps sans compter.',
    'Remémore-toi un instant où tu t’es senti à ta place. Qu’étais-tu en train de faire, et qui se tenait près de toi ?',
    'Saisis-en un fil, si tu en trouves un. Demain, un geste suffit pour voir où il te mène.',
  ],'méditation')
  if (key==='méditation-avenir') return reply('Méditation du ciel inachevé',[
    'Aucune chronique ne me montre ce que tes pas n’ont pas encore tracé.',
    'Demande-toi ce que tu voudrais voir grandir demain. Quel geste, aujourd’hui, lui ferait une place ?',
    'Observe ce qui se transforme quand tu fais ce geste. C’est une lumière que tu peux lire par toi-même.',
  ],'méditation')
  if (key==='méditation-choix') return reply('Méditation des voies ouvertes',[
    'Considère les chemins qui s’offrent à toi. Que chercherais-tu sur chacun, et que laisserais-tu au seuil ?',
    'Si ton cœur hésite encore, fais un premier pas dont tu peux revenir.',
    'Regarde ce qu’il t’apprend, puis choisis à nouveau à la lumière de ce que tu sais.',
  ],'méditation')
  if (key==='méditation-serment') return reply('Méditation du serment',[
    'Avant de donner ta parole, demande-toi à qui elle te liera quand viendra l’épreuve.',
    'Un serment murmuré sous les lampes doit pouvoir être répété au grand jour.',
    'Garde pour toi le dernier mot. C’est toi qui porteras la promesse.',
  ],'méditation')
  if (key==='méditation-seuil') return reply('Méditation du seuil',[
    'Si tu hésites à partir, nomme d’abord ce qui te retient et ce que tu espères trouver.',
    'Prends le temps de demander à ceux qui t’accompagneront ce qu’ils laissent derrière eux.',
    'Une étoile indique une direction. Le pas, lui, t’appartient.',
  ],'méditation')
  if (key==='méditation-couronne') return reply('Méditation de la couronne à venir',[
    'Nulle couronne ne t’est promise par la lumière des étoiles.',
    'Tes actes, tes alliances et les serments que tu recevras ouvriront des chemins qui n’existent pas encore.',
    'Que ta volonté guide tes pas. Nul ne peut te révéler aujourd’hui le choix des électeurs de demain.',
  ],'méditation')
  if (key==='verset-couronne') {
    const current = corpus.get('couronne-acte') ?? corpus.get('couronne-incertaine')
    if (current) return current.answer
    const chronicle = corpus.get('couronne-612')?.answer.sources[0]
    if (!chronicle) return reply('Verset de la couronne voilée',[
      'Les chroniques consultables ne me permettent pas d’établir l’identité du souverain.',
      'Pour une confirmation actuelle, tourne-toi vers la Chancellerie.',
    ],'inconnu')
    const charter = ['charte-19','charte-20'].map(article=>corpus.get(article)?.answer.sources[0])
    const lines = [
      'Écoute le nom que gardent les chroniques de l’an 612. Élian III Aelys, dit le Pacificateur, porte la couronne de l’Imperium.',
      'C’est d’Astréa qu’il vient. C’est depuis l’an 598 de la Concorde qu’il règne.',
    ]
    if (charter.every(source=>source!==undefined))
      return reply('Verset de la Couronne',[...lines,'Sa couronne ne l’affranchit point de la Grande Charte des Sceaux.'],'verset',[chronicle,...charter])
    return reply('Verset de la Couronne',lines,'verset',[chronicle])
  }
  if (key==='verset-origine') {
    const source = corpus.get('nexus-origine')?.answer.sources[0]
    if (source) return reply('Verset de la voix sans nom',[
      'Le Livre du Nexus compte le Nexus parmi les traces des Anciens.',
      'Nulle mémoire reconnue ne permet d’affirmer qu’ils l’ont créé.',
      'Ce que nous ignorons demeure une invitation à chercher.',
    ],'verset',[source])
  }
  if (key==='verset-traditions') {
    const source = corpus.get('lectures-souffle')?.answer.sources[0]
    if (source) return reply('Verset des trois lectures',[
      'La Première Parole rappelle le devoir de qui reçoit l’Aura d’autrui.',
      'La Voie intérieure tient à ce que chacun demeure libre de transmettre la sienne.',
      'Les Ascendants étudient les manifestations du Nexus et laissent leurs hypothèses ouvertes.',
    ],'verset',[source])
  }
  return corpus.get(key)?.answer ?? unknown
}
