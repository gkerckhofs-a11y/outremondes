export const shields: Record<string, string> = {
  Français: 'M10 7H110V62Q110 104 60 128Q10 104 10 62Z',
  Ibérique: 'M10 7H110V75A50 50 0 0 1 10 75Z',
  Losange: 'M60 4L115 65L60 128L5 65Z',
  Échancré: 'M12 9H108Q83 28 108 38V62Q103 107 60 127Q13 105 12 62Z',
}
export const partitions: Record<string, string> = {
  Uni: '',
  Parti: 'M60 0H120V140H60Z',
  Coupé: 'M0 65H120V140H0Z',
  Tranché: 'M0 132L120 0V140H0Z',
  Taillé: 'M0 0L120 132V140H0Z',
  Écartelé: 'M60 0H120V65H60ZM0 65H60V140H0Z',
  Chevron: 'M0 90L60 35L120 90V140H0Z',
}
export const ordinaries: Record<string, string> = {
  Aucune: '',
  Chef: 'M0 8H120V35H0Z',
  Fasce: 'M0 54H120V73H0Z',
  Pal: 'M51 0H69V140H51Z',
  Bande: 'M-10 3L6 -11L131 119L115 133Z',
  Croix: 'M51 0H69V55H120V72H69V140H51V72H0V55H51Z',
  Sautoir: 'M0 0L60 55L120 0V18L70 65L120 112V132L60 76L0 132V112L50 65L0 18Z',
}
export const tinctures: Record<string, string> = {
  Or: '#e3c36f',
  Argent: '#f3ede0',
  Azur: '#214578',
  Gueules: '#882e40',
  Sinople: '#235a48',
  Sable: '#20272c',
  Pourpre: '#664277',
}
const figures: Record<string, string> = {
  Faucon: 'M4 35L25 44L36 33L42 25L54 26L61 32L49 33L45 44L57 43L46 51L34 50L21 60L25 48L4 42Z',
  Poisson: 'M4 34Q22 10 45 29L59 19V48L45 38Q21 60 4 34Z',
  Loup: 'M8 46L18 27L23 10L32 21L44 14L41 28L58 35L50 43L36 42L26 56Z',
  Serpent: 'M9 49Q52 65 34 41Q5 24 29 15Q43 10 53 20L47 27L35 21Q14 21 41 37Q64 70 9 55Z',
  Croissant: 'M45 6A27 27 0 1 0 53 52A25 25 0 0 1 45 6Z',
  Étoile: 'M32 4L39 23L60 24L44 38L49 60L32 47L14 60L20 38L4 24L25 23Z',
  Comète: 'M6 57L20 27L24 36L55 7L42 32L60 27L30 53Z',
  Soleil:
    'M32 3L38 17L52 9L49 25L63 32L49 39L52 55L38 47L32 61L26 47L12 55L15 39L1 32L15 25L12 9L26 17Z',
  Feuille: 'M8 48Q9 15 56 7Q56 52 21 51L12 60L9 57L37 29Z',
  Sapin: 'M32 3L49 25H41L55 41H45L60 52H36V61H28V52H4L19 41H9L23 25H15Z',
  Trèfle: 'M30 43C-2 51 3 19 23 25C10 1 54 1 41 25C62 18 70 51 36 43L40 61H25Z',
  Fleur:
    'M32 4Q51 19 36 38Q51 16 60 29Q66 40 43 44L37 49L42 55H22L27 49L21 44Q0 41 5 29Q15 16 28 38Q13 20 32 4Z',
  Coupe: 'M9 8H55L49 31Q45 40 36 42V53L50 57V61H14V57L28 53V42Q17 39 15 31Z',
  Cloche: 'M7 47L14 39L17 23Q17 9 29 9V5H35V9Q48 12 48 23L51 39L58 47V51H7ZM25 54H40Q34 66 25 54Z',
  Ancre:
    'M28 5H36V17H46V23H36V48Q47 47 52 38L45 40L55 27L62 40L57 38Q54 54 32 61Q10 54 6 38L2 40L9 27L19 40L12 38Q17 47 28 48V23H18V17H28Z',
  Roue: 'M32 3A29 29 0 1 0 32.1 3ZM28 12V26L16 19ZM38 13L49 21L38 27ZM53 30L54 41L41 34ZM40 42L48 48L36 55ZM27 42V54L15 47ZM22 33L10 40V29Z',
  Mont: 'M2 53L20 25L28 35L41 10L62 53Z',
  Livre: 'M4 13Q17 9 30 18V53Q18 44 4 48ZM34 18Q47 9 60 13V48Q45 44 34 53Z',
}
export const charges = Object.keys(figures)
export type Arms = {
  shape: string
  partition: string
  ordinary: string
  charge: string
  field: string
  second: string
  metal: string
}
export const defaultArms: Arms = {
  shape: 'Français',
  partition: 'Uni',
  ordinary: 'Aucune',
  charge: 'Faucon',
  field: 'Azur',
  second: 'Gueules',
  metal: 'Or',
}
export function validArms(v: unknown): v is Arms {
  if (!v || typeof v !== 'object') return false
  const obj = v as Arms
  if (Object.keys(obj).length !== 7) return false
  return Object.entries({
    shape: shields,
    partition: partitions,
    ordinary: ordinaries,
    charge: figures,
    field: tinctures,
    second: tinctures,
    metal: tinctures,
  }).every(
    ([k, options]) =>
      typeof obj[k as keyof Arms] === 'string' && Object.hasOwn(options, obj[k as keyof Arms]),
  )
}
function light(name: string) {
  const rgb = tinctures[name]
    .slice(1)
    .match(/../g)!
    .map((x) => parseInt(x, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722
}
export function contrast(a: Arms) {
  const grounds = a.partition === 'Uni' ? [a.field] : [a.field, a.second]
  return Math.min(
    ...grounds.map((x) => {
      const [hi, lo] = [light(x), light(a.metal)].sort((a, b) => b - a)
      return (hi + 0.05) / (lo + 0.05)
    }),
  )
}
export function shieldSvg(a: Arms) {
  if (!validArms(a)) throw Error('Composition inconnue')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="402" viewBox="0 0 120 134"><defs><clipPath id="shield"><path d="${shields[a.shape]}"/></clipPath></defs><g clip-path="url(#shield)"><rect width="120" height="134" fill="${tinctures[a.field]}"/><path d="${partitions[a.partition]}" fill="${tinctures[a.second]}"/><path d="${ordinaries[a.ordinary]}" fill="${tinctures[a.metal]}"/><path transform="translate(24 27) scale(1.12)" d="${figures[a.charge]}" fill-rule="evenodd" fill="${tinctures[a.metal]}" stroke="${tinctures[a.field]}" stroke-width="1.5"/></g><path d="${shields[a.shape]}" fill="none" stroke="#b09a6a" stroke-width="3"/></svg>`
}
