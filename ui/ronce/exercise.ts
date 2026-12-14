import { battleVerdict, resolveLand, type Army, type Site } from '../../lib/war-resolver'
import { gates, neighbours, systems, systemById } from '../../lib/gate-network'
import { sectorAnchor } from '../../lib/territory-geometry'

export const chart = {
  systems: systems.map(({ id, name }) => ({
    id,
    name,
    xy: sectorAnchor(name, false, { x: 500, y: 265 }),
    mob: sectorAnchor(name, true, { x: 200, y: 265 }),
  })),
  gates: gates.map(({ a, b }) => [a, b]),
}

export const exercises = [
  { title: 'Manœuvres de Ronce', note: 'Exercice des trois Maisons', left: 3, right: 2 },
  { title: 'À forces égales', note: 'Variante de l’exercice', left: 3, right: 3 },
  { title: 'La garnison renforcée', note: 'Variante de l’exercice', left: 3, right: 4 },
] as const

const sites: Site[] = ['ilyne', 'ronce', 'selas'].map((id, i) => {
  const title = i ? 'ordan' : 'valdrenn'
  return { id, system: 'Meros', holder: title, controller: title, ancestral: null, fort: false }
})

function legion(house: string, origin: string, size: number): Army {
  const id = 'legion-' + house
  return { id, house, origin, units: Array.from({ length: size }, (_, i) => ({ id: id + '-' + i, paid: true })) }
}

// Training has no campaign input, no order form and no persistence.
export function simulateRonce(exercise: (typeof exercises)[number]) {
  const { left, right } = exercise
  const forces = [legion('valdrenn', 'ilyne', left), legion('ordan', 'ronce', right)]
  const resolution = resolveLand(sites, forces, {
    'legion-valdrenn': { action: 'attaquer', target: 'ronce' },
    'legion-ordan': { action: 'tenir', retreats: ['selas'] },
  })
  const verdict = battleVerdict(resolution.battles[0], forces[0].id)
  const controller = resolution.captures.ronce || sites[1].controller!
  const title =
    verdict === 'victoire'
      ? 'Valdrenn prend Ronce'
      : verdict === 'statu quo'
        ? 'Statu quo sur Ronce'
        : 'Ordan tient bon'
  const caption =
    verdict === 'victoire'
      ? 'Les Veilleurs se replient sur Sélas. Ordan conserve le titre de Ronce.'
      : verdict === 'statu quo'
        ? 'Les positions sont maintenues. Ronce reste aux mains d’Ordan.'
        : 'La Légion des Verrières regagne Ilyne. Les Veilleurs gardent Ronce.'
  const stats = [
    ['Valdrenn', left + ' cohortes'],
    ['Ordan', right + ' cohortes'],
  ]
  const captions = [
    {
      house: 'valdrenn',
      who: 'Maison Valdrenn · Orbite de Meros',
      title: 'La bataille de Ronce',
      caption: 'La Flottille du Cerf couronné veille sur le système de Meros.',
      stats: [
        ['Flottille', 'Cerf couronné'],
        ['Escadres', '3'],
      ],
    },
    {
      house: 'sereim',
      who: 'Maison Sereïm · Porte du Ciel',
      title: 'D’Halys à Solance',
      caption: 'La Flottille des Deux Clefs franchit la Porte du Ciel.',
      stats: [
        ['Départ', 'Halys'],
        ['Arrivée', 'Solance'],
      ],
    },
    {
      house: 'valdrenn',
      who: 'Valdrenn · Légion des Verrières',
      title: 'La marche sur Ronce',
      caption: 'Venue d’Ilyne, la Légion des Verrières approche des Veilleurs de Ronce.',
      stats,
    },
    {
      house: 'ordan',
      who: 'Valdrenn · Ordan',
      title: 'Le choc des légions',
      caption: 'Dans les terres rouges de Ronce, les deux bannières se font face.',
      stats,
    },
    {
      house: controller,
      who: 'Bilan de l’exercice · Ronce',
      title,
      caption,
      stats: [
        ['Titre', 'Ordan'],
        ['Contrôle', controller === 'valdrenn' ? 'Valdrenn' : 'Ordan'],
      ],
    },
  ]
  return { verdict, controller, captions, positions: resolution.positions }
}

const places: Record<string, string> = { ilyne: 'Ilyne', ronce: 'Ronce', selas: 'Sélas' }
const names: Record<string, string> = {
  'legion-valdrenn': 'Légion des Verrières',
  'legion-ordan': 'Veilleurs de Ronce',
}
export function positionSummary(p: ReturnType<typeof simulateRonce>['positions'][number]) {
  return [
    names[p.id],
    p.place ? places[p.place] : 'Dissoute',
    p.units.length + ' cohorte' + (p.units.length > 1 ? 's' : ''),
  ].join(' · ')
}

const fleets: Record<string, string> = {
  meros: 'Le Cerf couronné de Valdrenn y tient l’orbite.',
  orvane: 'La Flottille de l’Horizon d’Ordan y tient l’orbite.',
  halys: 'Les Deux Clefs de Sereïm partent d’ici pour Solance.',
  solance: 'Les Deux Clefs de Sereïm y arrivent au terme du passage.',
}
export function systemSummary(id: string) {
  return {
    name: systemById.get(id)?.name,
    message: fleets[id] || 'Aucune flottille au départ de cet exercice.',
    adjacent: neighbours
      .get(id)
      ?.map((next) => systemById.get(next)?.name)
      .join(', '),
  }
}
