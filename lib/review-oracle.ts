import { reviewSimulation, reviewModel } from './review-target'
import type { OracleVoiceMode } from './oracle-voice-style'

// Le format est celui du fournisseur attendu par les contrôles existants.
// Aucun transport HTTP, aucun jeton et aucun contenu utilisateur reproduit.
export function reviewOracleCompletion(model:string, contents:string) {
  if(model!==reviewModel || !reviewSimulation())return
  let data:{type?:OracleVoiceMode;question?:string;faits_proteges?:{id:string}[];sources?:string[]}
  try {data=JSON.parse(contents)} catch {return}
  const modes=['documentaire','mixte','méditation','inconnu','lecture-scripturaire','méditation-scripturaire']
  if(!data || !data.type || !modes.includes(data.type) ||
    !Array.isArray(data.faits_proteges) || data.faits_proteges.length>4 || !Array.isArray(data.sources))return
  const documentary=data.type==='documentaire'||data.type==='mixte'
  const question=typeof data.question==='string' ? data.question.toLowerCase() : ''
  const voyage=/voyage|route|étoile|horizon|seuil/.test(question)
  const promise=/serment|fidélité|loyauté|parole/.test(question)
  const theme=voyage ? 'du chemin éclairé' : promise ? 'de la parole pesée' : 'de la lampe patiente'
  const reflections=voyage ?
    ['Que souhaites-tu emporter avant de franchir ce seuil ?', 'Comment comparer les chemins qui se présentent à toi ?', 'Quelle part de cette décision peux-tu partager avec tes compagnons ?'] :
    promise ? ['Que souhaites-tu préserver dans ta parole donnée ?', 'Comment éclairer ce choix avec ceux qui t’entourent ?', 'Quelle responsabilité es-tu prêt à porter ?'] :
    ['Que souhaites-tu comprendre avant de prendre ta décision ?', 'Comment écouter les avis sans renoncer à ton jugement ?', 'Quelle possibilité veux-tu examiner avec attention ?']
  const poetry=voyage ?
    ['Le chemin se dessine dans la patience avant de s’ouvrir sous tes pas.', 'Observe les étoiles sans leur demander de choisir à ta place.', 'Quelle lumière voudrais-tu emporter vers un horizon encore inconnu ?'] :
    promise ? ['Comme la cire du sceau, une parole demande du soin avant de prendre forme.', 'Écoute les voix qui entourent ta décision sans leur abandonner ton jugement.', 'Quelle promesse peux-tu porter avec une fidélité librement choisie ?'] :
    ['Une lampe posée près de la carte laisse encore des chemins dans la pénombre.', 'Prends le temps de distinguer tes souhaits des attentes qui te traversent.', 'Quel premier pas choisirais-tu si tu pouvais écouter ta réflexion en paix ?']
  return {usage:{input:0,output:0}, content:{
    type:data.type,titre:'Verset '+theme,
    versets:(documentary?reflections:poetry).slice(0,Math.max(1,3-data.faits_proteges.length)),
    sources:data.sources,faits_utilises:data.faits_proteges.map(f=>f.id),
  }}
}
