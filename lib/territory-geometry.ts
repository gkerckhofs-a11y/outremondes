// Drawing coordinates only. Movement is resolved against the published network of gates.
export type Point = { x: number; y: number }
type ChartWorld = { id: string; x: number; y: number; position?: Point }

export function chartSeed(key: string) {
  let value = 2166136261
  for (const c of key) value = Math.imul(value ^ c.charCodeAt(0), 16777619)
  return value >>> 0
}

export function polygonPath(points: Point[]) {
  return points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ') + ' Z'
}

// Clip a territory to the half-plane nearest its own planet. Neighbours share the same border.
function bisect(polygon: Point[], site: Point, neighbour: Point) {
  const dx = neighbour.x - site.x, dy = neighbour.y - site.y
  const middle = (dx * (site.x + neighbour.x) + dy * (site.y + neighbour.y)) / 2
  const distance = (p: Point) => p.x * dx + p.y * dy - middle
  const clipped: Point[] = []
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i], b = polygon[(i + 1) % polygon.length]
    const da = distance(a), db = distance(b)
    if (da <= 0) clipped.push(a)
    if ((da <= 0) !== (db <= 0)) {
      const t = da / (da - db)
      clipped.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
    }
  }
  return clipped
}

export function chartSystem<W extends ChartWorld>(name: string, worlds: W[], width: number, height: number) {
  const angle = chartSeed(name) / 4294967296 * Math.PI * 2
  const cx = width / 2, cy = height / 2, rx = width * .46, ry = height * .42
  const outline = Array.from({ length: 60 }, (_, i) => {
    const a = i * Math.PI / 30
    const r = 1 + .055 * Math.sin(3 * a + angle) + .026 * Math.cos(5 * a - angle)
    return { x: cx + rx * r * Math.cos(a), y: cy + ry * r * Math.sin(a) }
  })
  const sorted = [...worlds].sort((a,b) => a.y - b.y || a.x - b.x || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const sites = sorted.map((world, i) => {
    if (world.position) return { world, x:world.position.x*width, y:world.position.y*height }
    const theta = angle + i * Math.PI * (3 - Math.sqrt(5))
    const radius = sorted.length === 1 ? 0 : .88 * Math.sqrt((i + .4) / sorted.length)
    return { world, x: cx + rx * radius * Math.cos(theta), y: cy + ry * radius * Math.sin(theta) }
  })
  const cells = sites.map(site => {
    let polygon = outline
    for (const other of sites) if (site !== other) polygon = bisect(polygon, site, other)
    return { ...site, path: polygonPath(polygon) }
  })
  return { outline: polygonPath(outline), cells }
}

// The portrait composition preserves every correspondence while leaving room for touch targets.
const anchors: Record<string, [number, number, number, number]> = {
  Meros: [143,138,84,86], Solance: [373,264,210,217], 'Astréa': [570,177,116,314],
  Teras: [140,382,316,78], Halys: [364,76,71,196], Orvane: [737,89,305,289],
  Veyr: [570,448,299,470], Kareth: [852,303,79,474], Neris: [732,383,197,404],
}
export function sectorAnchor(name: string, portrait: boolean, fallback: Point, anchor?: Point): Point {
  if (anchor) return portrait
    ? {x: 40 + (1-anchor.y)*320, y: 22 + anchor.x*473}
    : {x: 34 + anchor.x*932, y: 10 + anchor.y*482}
  const pos = anchors[name]
  return pos ? { x: pos[portrait ? 2 : 0], y: pos[portrait ? 3 : 1] } : fallback
}
