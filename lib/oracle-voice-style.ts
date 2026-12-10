import type { OracleAnswer, OracleSource } from './oracle-corpus'

export const geminiMeditationPrefix = 'gemini-meditation:'

const cadences = [
  {
    keys:/^(couronne|charte-(?!49\b)|acte-(?!souffle-)|titulaire-|commissair|institutions)/u,
    title:'Verset du sceau et de la bannière',
    coda:'Souverain ou vassal, regarde le sceau avant la bannière. Le premier dit à quoi la seconde s’est engagée.',
  },
  {
    keys:/^(chevalerie|lexique-(?:chevalerie|ordre|lame)|charte-49)/u,
    title:'Verset de la lame et du serment',
    coda:'Garde la lame au fourreau le temps de peser ton serment. Le métal se forge plus vite que la fidélité.',
  },
  {
    keys:/^(atlas-|explorateur|exploration|lexique-(?:porte|passeur))/u,
    title:'Verset du seuil et des étoiles',
    coda:'Demande la carte, puis écoute ceux qui ont franchi le seuil. Toute route se lit une fois dans l’encre et une fois sous les étoiles.',
  },
  {
    keys:/^(fondation|lexique-(?:maison|vassal|suzerain))/u,
    title:'Verset de la demeure et du nom',
    coda:'Quand la bannière se lève, souviens-toi des mains qui l’ont tissée. C’est à ces mains que tu demanderas de la tenir dans la nuit.',
  },
  {
    keys:/^(metiers|competences|choix-metier|lexique-(?:metier|competence))/u,
    title:'Verset du geste appris',
    coda:'Lorsqu’un titre brille plus fort qu’un geste appris, regarde les mains. Elles se souviennent de ce que la voix promet.',
  },
  {
    keys:/^(aura|ressources|nexus-souffle|lexique-aura)/u,
    title:'Verset de la mesure et du Souffle',
    coda:'Ce que tu reçois a son poids. Pèse aussi ce que tu choisis d’en faire.',
  },
  {
    keys:/^(nexus-|lectures-souffle|acte-souffle-|lexique-souffle)/u,
    title:'Verset de la mémoire du Nexus',
    coda:'Laisse les voix se répondre. Une étoile éclaire un seuil, et pourtant son éclat ne raconte point tout le ciel.',
  },
]

const crossroads = {
  title:'Verset des chemins qui se croisent',
  coda:'Pose ces récits côte à côte comme des feuilles sous la lampe. Alors seulement regarde où leurs chemins se croisent.',
}
const memory = {
  title:'Verset de la mémoire ouverte',
  coda:'Porte ces paroles à la lumière du Nexus. Ce que l’encre a gardé, le jugement doit encore le peser.',
}

export function oracleCadence(sources:readonly OracleSource[]) {
  const styles = new Set(sources.filter(source=>source.available!==false)
    .map(source=>cadences.find(item=>item.keys.test(source.key ?? '')))
    .filter(style=>style!==undefined))
  return styles.size>1 ? crossroads : styles.values().next().value ?? memory
}

export type OracleVoiceMode = 'documentaire' | 'mixte' | 'méditation' | 'inconnu' | 'lecture-scripturaire' | 'méditation-scripturaire'

export function oracleComposedVersion(version:string) {
  const match = /^oracle-voix-v2:([a-z0-9.-]+):(documentaire|mixte|méditation|inconnu|lecture-scripturaire|méditation-scripturaire):([0-4]):[a-f0-9]{64}$/u.exec(version)
  if (match) return {model:match[1],mode:match[2] as OracleVoiceMode,protectedLines:Number(match[3])}
}

export function oracleComposedByAI({kind,version}:Pick<OracleAnswer,'kind'|'version'>) {
  return Boolean(oracleComposedVersion(version)) ||
    kind==='méditation' && version.startsWith(geminiMeditationPrefix)
}
