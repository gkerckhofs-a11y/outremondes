import type { OracleAnswer } from './oracle-corpus'
import { searchForm } from './lecture'

const help = {
  'aide-détresse': [
    'Si vous risquez de vous faire du mal maintenant, appelez les secours. En Belgique, composez le 112.',
    'Si vous avez besoin de parler, le 0800 32 123 est la ligne d’écoute du Centre de Prévention du Suicide en Belgique francophone. Vous pouvez aussi contacter tout de suite une personne de confiance.',
  ],
  'aide-blessure': [
    'Prévenez l’organisation ou un secouriste sur place. En cas d’urgence en Belgique, appelez le 112 pour joindre les secours. Ailleurs, appelez les secours locaux.',
  ],
  'aide-menace': [
    'Si vous le pouvez sans vous exposer, éloignez-vous et rejoignez un lieu sûr. Prévenez l’organisation ou une personne de confiance. Si le danger est immédiat, appelez les secours locaux. En Belgique, le 101 permet de joindre la police en urgence.',
  ],
  'aide-scène': [
    'Vous pouvez interrompre la scène à tout moment. Dites « STOP JEU » si vous le pouvez, éloignez-vous de la scène et prévenez l’organisation ou l’arbitre. Vous pouvez choisir de ne pas reprendre la scène.',
  ],
}

export function oracleHelpKey(question: string) {
  const text = searchForm(question).replace(/[^a-z0-9 ]/g,' ').replace(/ +/g,' ')
  const real = /\b(hors (jeu|role)|en dehors du jeu|dans la vraie vie|pour de vrai|en vrai|reel(le|lement)?|vraiment|irl)\b/.test(text)
  const scene = /\b(scene|role|jeu|gn|partie|animation|evenement)\b/.test(text)
  const fictional = /\b((mon|son|le) personnage|dans la fiction|en personnage|en jeu|cote rp)\b/.test(text)
  if ((!fictional || real) && /\b(je (?:veux|vais|souhaite) (?:me suicider|mourir|en finir|me tuer|me faire du mal|mettre fin a ma vie)|je n ai plus envie de vivre|ma vie ne vaut plus la peine d etre vecue|je pense a (?:me suicider|mettre fin a ma vie|me tuer))\b/.test(text))
    return 'aide-détresse'
  const participant = /\b(joueur|joueuse|participant|participante|benevole|personne|ami|amie)\b/.test(text)
  const injury = /\b(bless\w*|saign\w*|accident|malaise|inconscient\w*)\b/.test(text)
  const threat = /\b(menac\w*|agress\w*|violence\w*|harcel\w*|danger)\b/.test(text)
  if ((real || participant && !fictional) && injury) return 'aide-blessure'
  if ((real || participant && !fictional && /\b(me|m|nous)\b/.test(text)) && threat) return 'aide-menace'
  const personal = /\b(me met mal a l aise|je ne suis pas a l aise|sans mon consentement|on me force|on me retient)\b/.test(text)
  if (scene && (personal || !fictional && /\b(stop|interrompre|arreter|quitter|retirer)\b/.test(text) &&
      /\b(je veux|je voudrais|je peux|puis je|comment|consentement)\b/.test(text))) return 'aide-scène'
}

export function oracleHelpAnswer(key: string): OracleAnswer | undefined {
  if (!Object.hasOwn(help,key)) return
  const lines=help[key as keyof typeof help]
  return { title:'Aide et sécurité', kind:'aide', version:key+'-v1', lines, sources:[] }
}
