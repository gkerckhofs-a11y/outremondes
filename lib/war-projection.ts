import type { warTable } from './war-table'
import { chartSystem, sectorAnchor } from './territory-geometry'
import { registeredSystemId } from './stellar-register'

type Board = Awaited<ReturnType<typeof warTable>>
export type SceneUnit = { name: string; houseId: string; shield: string | null }
export type SceneMarker = {
  key: string
  name: string
  system: string
  world?: string
  orbit?: string
  x: number
  y: number
  tint: string
  shield?: string | null
  legend?: string
  unit?: SceneUnit
  anonymous?: boolean
  blockaded?: boolean
  disputed?: boolean
  fortified?: boolean
}
export type SceneData = {
  markers: SceneMarker[]
  region: string
  links: { a: string; b: string }[]
}

// Keep the renderer independent of commands, private reports and headcounts.
// Its coordinates are normalised using the same two projections as the Atlas.
export function warProjection(
  {
    worlds,
    systems,
    links,
    orbital,
    orbitalZones,
  }: Pick<Board, 'worlds' | 'systems' | 'links' | 'orbital' | 'orbitalZones'>,
  region: string,
  compact: boolean,
): SceneData {
  const markers: SceneMarker[] = []
  const piece = (unit?: SceneUnit) => unit && { name: unit.name, houseId: unit.houseId, shield: unit.shield }
  const width = compact ? 400 : 1000,
    height = compact ? 550 : 530
  const charted = systems.filter((s) => s.traced !== false)
  for (const s of systems) {
    if (region ? region !== s.name : s.traced === false) continue
    const id = s.id ?? registeredSystemId(s.name)
    const anchor = sectorAnchor(s.name, compact, { x: (s.hub[0] * width) / 2490, y: (s.hub[1] * height) / 1650 },s.anchor)
    const x = anchor.x / width,
      y = anchor.y / height
    const local = worlds.filter((w) => w.system === s.name)
    if (region) {
      for (const { world: w, x, y } of chartSystem(region, local, 1, 1).cells) {
        const base = { key: 'w-' + w.id, system: s.name, world: w.id, name: w.name, x, y, tint: s.color }
        if (w.state === 'inexplorée') markers.push({ ...base, anonymous: true })
        else
          markers.push({
            ...base,
            unit: piece(w.counter),
            shield: w.shield,
            legend: w.holderName ?? undefined,
            fortified: w.fort,
            disputed: w.state === 'disputée',
            blockaded: w.blockaded,
          })
      }
    } else {
      const positions = local.filter((w) => w.counter && w.state !== 'inexplorée')
      markers.push({
        key: 's-' + id,
        name: s.name,
        system: s.name,
        x,
        y,
        tint: s.color,
        disputed: local.some((w) => w.state === 'disputée'),
        blockaded: local.some((w) => w.blockaded),
        legend: positions.length ? positions.length + (positions.length > 1 ? ' légions' : ' légion') : undefined,
      })
    }
    const zone = orbital && s.traced !== false && orbitalZones.find((z) => z.system === s.name)
    if (zone)
      markers.push({
        key: 'o-' + zone.id,
        name: 'Orbite de ' + s.name,
        system: s.name,
        orbit: zone.id,
        x: region ? 0.84 : x + (compact ? 0.092 : 0.056),
        y: region ? 0.094 : y - (compact ? 0.044 : 0.047),
        tint: s.color,
        unit: piece(zone.fleet),
      })
  }
  const names = new Set(charted.map((s) => s.name))
  return {
    markers,
    region,
    links: region ? [] : links.filter((l) => names.has(l.a) && names.has(l.b)).map(({ a, b }) => ({ a, b })),
  }
}
