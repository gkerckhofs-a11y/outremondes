import type { Verdict } from './campaign-replay'

const fresco:Record<Verdict,string> = {
  victoire:'defile-imperial', 'statu quo':'paix-des-trois-voix', défaite:'croisade-des-cendres',
}
export const battleArt = (verdict:Verdict) => '/art/fresques/'+fresco[verdict]+'-lecture.webp'
