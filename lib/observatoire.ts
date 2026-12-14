import landscapes from '../data/paysages/index.json'
import { chartedWorlds, type AtlasWorld } from './atlas'
import type { Db } from './db'
import { gates } from './gate-network'
import { registeredSystems } from './stellar-register'
import { chartSystem, sectorAnchor, type Point } from './territory-geometry'
import { warTable } from './war-table'

export type ObservatoryBody = Point & {
  id: string
  name: string
  biome: string
  text: string
  resource: string
  landscape: boolean
  holder: string | null
  houseName: string | null
  houseImage: string | null
  liegeName: string | null
}

type Placement =
  | { traced: true; xy: Point; mob: Point }
  | { traced: false; xy: null; mob: null }

export type ObservatorySystem = Placement & {
  id: string
  name: string
  bodies: ObservatoryBody[]
}

export type ObservatoryData = {
  atlas: ObservatorySystem[]
  gates: { a: string; b: string }[]
}

// The common placeholder is not an illustration of a newly charted world.
export function hasLandscape(world: AtlasWorld) {
  return Boolean(world.publishedImage || (!world.noticeOnly && Object.hasOwn(landscapes, world.id)))
}

// A new system may have an Atlas entry before either chart has a position for it.
function placement(name: string, traced: boolean): Placement {
  const missing = { x: 0, y: 0 }
  const xy = sectorAnchor(name, false, missing)
  const mob = sectorAnchor(name, true, missing)
  return traced && xy !== missing && mob !== missing
    ? { traced: true, xy, mob }
    : { traced: false, xy: null, mob: null }
}

export async function observatoryData(db: Db): Promise<ObservatoryData> {
  const [visible, projection] = await Promise.all([
    chartedWorlds(db),
    warTable(db, null, false, true),
  ])
  const notices = new Map(visible.map(w => [w.id, w]))
  const atlas = registeredSystems(visible).map(({ id, name, traced }) => {
    // Keep the same geometry as the strategic chart, including the space left
    // for anonymous signals. Only pass known worlds and public fields to React.
    const local = projection.worlds.filter(w => w.system === name)
    const bodies = chartSystem(name, local, 1, 1).cells.flatMap(({ world, x, y }) => {
      const notice = notices.get(world.id)
      if (!notice || notice.system !== name || world.state === 'inexplorée') return []
      // Only the Atlas join resolves a listed holder. A banner is not a title.
      const holder = notice.houseName ? notice.holder : null
      return [{
        id: notice.id,
        name: notice.name,
        x, y,
        biome: notice.noticeOnly ? '' : notice.biome,
        text: typeof notice.record.geography === 'string' ? notice.record.geography : '',
        resource: notice.sheet.resources,
        landscape: hasLandscape(notice),
        holder,
        houseName: holder ? notice.houseName : null,
        houseImage: holder ? notice.houseImage : null,
        liegeName: holder && notice.liege ? notice.liegeName : null,
      }]
    })
    return { id, name, ...placement(name, traced), bodies }
  })
  const placed = new Set(atlas.filter(s => s.traced).map(s => s.id))
  return {
    atlas,
    gates: gates.filter(g => placed.has(g.a) && placed.has(g.b)).map(({ a, b }) => ({ a, b })),
  }
}
