import { charges, type Drawings } from './figures'
import {
  chevron,
  counterchanged,
  distributionChoices,
  distributions,
  fitFigure,
  layoutChoices,
  placement,
  type Cell,
  type Distribution,
  type Layout,
} from './armorial-layout'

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
// Original paths of seven-field seals, retained for houses founded with the first editor.
const legacyFigures: Record<string, string> = {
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
export const skyPatterns = ['Aucun', 'Orbites', 'Constellation'] as const
export const sizes = ['Petite', 'Moyenne', 'Grande'] as const
export const orientations = ['Naturelle', 'Contournée'] as const
export type FigureStyle = {
  charge: string
  color: string
  orientation: (typeof orientations)[number]
  size: (typeof sizes)[number]
}
export type Arms = {
  shape: string
  partition: string
  ordinary: string
  charge: string
  field: string
  second: string
  metal: string
  studio?: {
    layout: Layout
    companion: string
    companionColor: string
    ordinaryColor: string
    orientation: (typeof orientations)[number]
    size: (typeof sizes)[number]
    sky: (typeof skyPatterns)[number]
    distribution?: Distribution
    linkedSizes?: boolean
    companionSize?: FigureStyle['size']
    companionOrientation?: FigureStyle['orientation']
    third?: FigureStyle
    fourth?: FigureStyle
  }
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
export function studioArms(a: Arms): Arms & { studio: NonNullable<Arms['studio']> } {
  return {
    ...a,
    studio: a.studio ?? {
      layout: 'Suivre la partition' as const,
      companion: 'Comète',
      companionColor: a.metal,
      ordinaryColor: a.metal,
      orientation: 'Naturelle' as const,
      size: 'Moyenne' as const,
      linkedSizes: true,
      sky: 'Aucun' as const,
    },
  }
}
type StudioArms = ReturnType<typeof studioArms>
export function cellsFor(a: Arms) {
  return placement(
    a.shape,
    a.partition,
    a.studio?.layout ?? 'Suivre la partition',
    a.studio?.distribution,
  )
}
export function figurePalette(a: Arms, cells: Cell[]): FigureStyle[] {
  const st = a.studio!
  const primary = { charge: a.charge, color: a.metal, orientation: st.orientation, size: st.size }
  const secondary = {
    charge: st.companion,
    color: st.companionColor,
    orientation: st.companionOrientation ?? 'Naturelle',
    size: st.linkedSizes ? st.size : (st.companionSize ?? st.size),
  }
  const pair = [primary, secondary]
  return [
    ...pair,
    st.third ?? pair[cells.find((c) => c.figure === 2)?.base ?? 0],
    st.fourth ?? pair[cells.find((c) => c.figure === 3)?.base ?? 0],
  ]
}
export function prepareArrangement(a: StudioArms): StudioArms {
  const cells = cellsFor(a),
    st = a.studio
  if (st.distribution === counterchanged && !distributionChoices(cells).includes(counterchanged))
    return { ...a, studio: { ...st, distribution: 'Même figure' } }
  if (st.distribution !== 'Chaque emplacement') return a
  const palette = figurePalette(a, cells),
    indices = cells.map((c) => c.figure)
  return {
    ...a,
    studio: {
      ...st,
      ...(indices.includes(2) && !st.third ? { third: palette[2] } : {}),
      ...(indices.includes(3) && !st.fourth ? { fourth: palette[3] } : {}),
    },
  }
}
function figureColor(a: Arms, cell: Cell, selected: FigureStyle) {
  if (a.studio?.distribution === counterchanged) return cell.fields[0] === 0 ? a.second : a.field
  return selected.color
}
export function editFigure(a: StudioArms, index: number, patch: Partial<FigureStyle>): StudioArms {
  const current = figurePalette(a, cellsFor(a))[index]
  const figure = { ...current, ...patch }
  const st = a.studio
  if (index === 0)
    return {
      ...a,
      charge: figure.charge,
      metal: figure.color,
      studio: {
        ...st,
        size: figure.size,
        orientation: figure.orientation,
        ...(patch.size && !st.linkedSizes ? { companionSize: st.companionSize ?? st.size } : {}),
      },
    }
  if (index === 1)
    return {
      ...a,
      studio: {
        ...st,
        companion: figure.charge,
        companionColor: figure.color,
        ...(patch.size ? { companionSize: patch.size, linkedSizes: false } : {}),
        companionOrientation: figure.orientation,
      },
    }
  return { ...a, studio: { ...st, [index === 2 ? 'third' : 'fourth']: figure } }
}
function validFigure(f: unknown): f is FigureStyle {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return false
  const v = f as FigureStyle
  return (
    Object.keys(f).length === 4 &&
    charges.includes(v.charge) &&
    typeof v.color === 'string' &&
    Object.hasOwn(tinctures, v.color) &&
    orientations.includes(v.orientation) &&
    sizes.includes(v.size)
  )
}
const studioKeys = new Set([
  'layout',
  'companion',
  'companionColor',
  'ordinaryColor',
  'orientation',
  'size',
  'sky',
  'distribution',
  'linkedSizes',
  'companionSize',
  'companionOrientation',
  'third',
  'fourth',
])
export function validArms(v: unknown): v is Arms {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false
  const a = v as Arms
  const options = {
    shape: shields,
    partition: partitions,
    ordinary: ordinaries,
    field: tinctures,
    second: tinctures,
    metal: tinctures,
  }
  if (
    !Object.entries(options).every(([key, opts]) => {
      const value = a[key as keyof typeof options]
      return typeof value === 'string' && Object.hasOwn(opts, value)
    }) ||
    !charges.includes(a.charge)
  )
    return false
  if (!Object.hasOwn(a, 'studio'))
    return Object.keys(a).length === 7 && Object.hasOwn(legacyFigures, a.charge)
  const st = a.studio
  return (
    Object.keys(a).length === 8 &&
    !!st &&
    typeof st === 'object' &&
    !Array.isArray(st) &&
    Object.keys(st).every((k) => studioKeys.has(k)) &&
    (!Object.hasOwn(st, 'distribution') || distributions.includes(st.distribution!)) &&
    (!Object.hasOwn(st, 'linkedSizes') || typeof st.linkedSizes === 'boolean') &&
    (!Object.hasOwn(st, 'companionSize') || sizes.includes(st.companionSize!)) &&
    (!Object.hasOwn(st, 'companionOrientation') ||
      orientations.includes(st.companionOrientation!)) &&
    (!Object.hasOwn(st, 'third') || validFigure(st.third)) &&
    (!Object.hasOwn(st, 'fourth') || validFigure(st.fourth)) &&
    charges.includes(st.companion) &&
    typeof st.companionColor === 'string' &&
    Object.hasOwn(tinctures, st.companionColor) &&
    typeof st.ordinaryColor === 'string' &&
    Object.hasOwn(tinctures, st.ordinaryColor) &&
    (layoutChoices(a.partition).includes(st.layout) ||
      ['Au centre', 'En chef et en pointe', 'En quartiers alternés'].includes(st.layout)) &&
    orientations.includes(st.orientation) &&
    sizes.includes(st.size) &&
    skyPatterns.includes(st.sky) &&
    (st.distribution !== counterchanged ||
      distributionChoices(cellsFor(a)).includes(counterchanged))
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
function ratio(a: string, b: string) {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
export function contrast(a: Arms) {
  if (!a.studio)
    return Math.min(
      ...(a.partition === 'Uni' ? [a.field] : [a.field, a.second]).map((g) => ratio(g, a.metal)),
    )
  const cells = cellsFor(a),
    palette = figurePalette(a, cells),
    grounds = [a.field, a.second]
  return Math.min(
    ...cells.flatMap((c) =>
      c.fields.map((field) => ratio(grounds[field], figureColor(a, c, palette[c.figure]))),
    ),
  )
}
function skyPattern(sky: string) {
  if (sky === 'Orbites')
    return '<g transform="rotate(-27 60 64)" fill="none" stroke="currentColor" stroke-width=".65"><ellipse cx="60" cy="64" rx="68" ry="19"/><ellipse cx="60" cy="64" rx="75" ry="28"/><circle cx="106" cy="50" r="2" fill="currentColor"/></g>'
  if (sky === 'Constellation')
    return (
      '<path d="M5 46L20 26L39 33L60 13L75 24L99 18L115 41M12 88L27 68L46 83L68 76L90 99L108 89" stroke="currentColor" stroke-width=".65" fill="none"/>' +
      [
        [20, 26],
        [39, 33],
        [60, 13],
        [75, 24],
        [99, 18],
        [27, 68],
        [46, 83],
        [68, 76],
        [90, 99],
      ]
        .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.6" fill="currentColor"/>`)
        .join('')
    )
  return ''
}
function engravedShield(a: Arms, st: NonNullable<Arms['studio']>, drawings: Drawings) {
  const cells = cellsFor(a),
    palette = figurePalette(a, cells)
  const ids = ['first', 'second', 'third', 'fourth']
  const figures = [...new Set(cells.map((c) => c.figure))]
  const defs = figures
    .map((index) => {
      const drawing = drawings[palette[index].charge]
      if (!drawing) throw Error('Gravure manquante')
      const tone = (d: string | undefined, opacity: number) =>
        d
          ? `<path d="${d}" fill-rule="evenodd" fill="currentColor" opacity="${opacity}" stroke="none"/>`
          : ''
      return `<g id="${ids[index]}"><path d="${drawing.outline}" fill-rule="evenodd"/>${tone(drawing.shade, 0.34)}${tone(drawing.ink, 0.9)}</g>`
    })
    .join('')
  const fits = cells.map((cell) => {
    const figure = palette[cell.figure]
    const fit = fitFigure(cell, drawings[figure.charge].outline, figure.size)
    return { cell, figure, ...fit }
  })
  // Match the visible extent of the two figures, including repeats, within the tightest cell.
  const sharedSpan =
    st.linkedSizes && fits.length > 1
      ? Math.min(...fits.filter((f) => f.cell.figure < 2).map((f) => f.ink.visibleSpan * f.scale))
      : undefined
  const marks = fits
    .map(({ cell, figure, x, y, scale: fitted, ink }) => {
      const id = ids[cell.figure]
      const scale =
        sharedSpan !== undefined && cell.figure < 2 ? sharedSpan / ink.visibleSpan : fitted
      const sx = figure.orientation === 'Contournée' ? -scale : scale
      const color = figureColor(a, cell, figure)
      const engravingColor = light(color) < 0.12 ? '#eee1c6' : '#282724'
      return `<use href="#${id}" xlink:href="#${id}" transform="translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${sx.toFixed(5)} ${scale.toFixed(5)}) translate(${-ink.x} ${-ink.y})" fill="${tinctures[color]}" color="${engravingColor}" stroke="#292e38" stroke-width="1.7" stroke-linejoin="round" paint-order="stroke fill"/>`
    })
    .join('')
  const outline = shields[a.shape]
  const division = a.partition === 'Chevron' ? chevron(a.shape).path : partitions[a.partition]
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="360" height="402" viewBox="0 0 120 134"><defs><clipPath id="shield"><path d="${outline}"/></clipPath>${defs}</defs><g clip-path="url(#shield)"><rect width="120" height="134" fill="${tinctures[a.field]}"/>${division ? `<path d="${division}" fill="${tinctures[a.second]}"/>` : ''}<g color="#edd59c" opacity=".46">${skyPattern(st.sky)}</g>${ordinaries[a.ordinary] ? `<path d="${ordinaries[a.ordinary]}" fill="${tinctures[st.ordinaryColor]}"/>` : ''}${marks}</g><path d="${outline}" fill="none" stroke="#b19762" stroke-width="2.3"/></svg>`
}
export function composeShield(a: Arms, drawings: Drawings) {
  if (!validArms(a)) throw Error('Composition inconnue')
  if (a.studio) return engravedShield(a, a.studio, drawings)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="402" viewBox="0 0 120 134"><defs><clipPath id="shield"><path d="${shields[a.shape]}"/></clipPath></defs><g clip-path="url(#shield)"><rect width="120" height="134" fill="${tinctures[a.field]}"/><path d="${partitions[a.partition]}" fill="${tinctures[a.second]}"/><path d="${ordinaries[a.ordinary]}" fill="${tinctures[a.metal]}"/><path transform="translate(24 27) scale(1.12)" d="${legacyFigures[a.charge]}" fill-rule="evenodd" fill="${tinctures[a.metal]}" stroke="${tinctures[a.field]}" stroke-width="1.5"/></g><path d="${shields[a.shape]}" fill="none" stroke="#b09a6a" stroke-width="3"/></svg>`
}
