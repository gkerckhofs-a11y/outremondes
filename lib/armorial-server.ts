import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cellsFor, figurePalette, composeShield, type Arms } from './armorial'
import { engravingPath, figureUrl, type Drawings } from './figures'

const cache = new Map<string, string>()
export function drawingsFor(arms: Arms): Drawings {
  if (!arms.studio) return {}
  const cells = cellsFor(arms),
    palette = figurePalette(arms, cells)
  const names = new Set(cells.map((c) => palette[c.figure].charge))
  return Object.fromEntries(
    [...names].map((name) => {
      if (!cache.has(name)) {
        const file = join(process.cwd(), 'public', figureUrl(name))
        cache.set(name, engravingPath(readFileSync(file, 'utf8')))
      }
      return [name, cache.get(name)!]
    }),
  )
}
export function shieldSvg(arms: Arms) {
  return composeShield(arms, drawingsFor(arms))
}
