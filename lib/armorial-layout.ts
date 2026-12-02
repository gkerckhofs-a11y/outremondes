// Coordinates use the same 120 × 134 viewBox as the shield and its partitions.
type Point = [x: number, y: number]
type Polygon = Point[]
type Line = [a: number, b: number, c: number]
type Field = 0 | 1
export type Cell = { polygon: Polygon; label: string; fields: Field[]; base: Field; figure: number }

const automatic = 'Suivre la partition'
const centre = 'Au centre'
const across = 'Côte à côte'
const stacked = 'En chef et en pointe'
const triangle = 'Deux en chef, une en pointe'
const inverted = 'Une en chef, deux en pointe'
const quarters = 'En quartiers alternés'
const doubled = 'Deux figures par champ'
const firstOnly = 'Premier champ seul'
const secondOnly = 'Second champ seul'
export const layouts = [
  automatic,
  centre,
  across,
  stacked,
  triangle,
  inverted,
  quarters,
  doubled,
  firstOnly,
  secondOnly,
] as const
export type Layout = (typeof layouts)[number]
export const counterchanged = 'Même figure, couleurs inversées'
export const distributions = [
  'Par champ',
  'Même figure',
  counterchanged,
  'Chaque emplacement',
] as const
export type Distribution = (typeof distributions)[number]

const choices: Record<string, readonly Layout[]> = {
  Uni: [automatic, across, stacked, triangle, inverted, quarters],
  Parti: [automatic, doubled, firstOnly, secondOnly, centre],
  Coupé: [automatic, triangle, inverted, doubled, firstOnly, secondOnly, centre],
  Tranché: [automatic, doubled, firstOnly, secondOnly, centre],
  Taillé: [automatic, doubled, firstOnly, secondOnly, centre],
  Chevron: [automatic, firstOnly, secondOnly, centre],
  Écartelé: [automatic, quarters, firstOnly, secondOnly, centre],
}
export function layoutChoices(partition: string, saved?: Layout): readonly Layout[] {
  const options = choices[partition]
  return saved && !options.includes(saved) ? [...options, saved] : options
}

// Convex envelopes inside the outline. The indentation of the notched shield is kept clear.
const envelopes: Record<string, Polygon> = {
  Français: [
    [10, 7],
    [110, 7],
    [110, 62],
    [107, 79],
    [99, 96],
    [84, 112],
    [60, 128],
    [36, 112],
    [21, 96],
    [13, 79],
    [10, 62],
  ],
  Ibérique: [
    [10, 7],
    [110, 7],
    [110, 75],
    [106, 94],
    [95, 110],
    [79, 121],
    [60, 125],
    [41, 121],
    [25, 110],
    [14, 94],
    [10, 75],
  ],
  Losange: [
    [60, 4],
    [115, 65],
    [60, 128],
    [5, 65],
  ],
  Échancré: [
    [12, 9],
    [95, 9],
    [95, 85],
    [84, 106],
    [60, 127],
    [38, 113],
    [24, 97],
    [15, 77],
    [12, 62],
  ],
}
const vertical: Line = [1, 0, -60]
const horizontal: Line = [0, 1, -65]
const diagonal: Line = [1.1, 1, -132]
const reverseDiagonal: Line = [-1.1, 1, 0]
// A lozenge tapers at both ends. Lowering its chevron keeps both upper compartments usable.
export function chevron(shape: string): { path: string; left: Line; right: Line } {
  const apex = shape === 'Losange' ? 59 : 35
  return {
    path: `M0 ${apex + 55}L60 ${apex}L120 ${apex + 55}V140H0Z`,
    left: [55 / 60, 1, -apex - 55],
    right: [-55 / 60, 1, 55 - apex],
  }
}
const divides: Record<string, Line> = {
  Parti: vertical,
  Coupé: horizontal,
  Tranché: diagonal,
  Taillé: reverseDiagonal,
}
const value = ([a, b, c]: Line, [x, y]: Point) => a * x + b * y + c

function clip(poly: Polygon, boundary: Line, side = 1): Polygon {
  const out: Polygon = []
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length]
    const start = side * value(boundary, p),
      end = side * value(boundary, q)
    if (start >= 0) out.push(p)
    if ((start < 0 && end > 0) || (start > 0 && end < 0)) {
      const t = start / (start - end)
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])])
    }
  }
  return out
}
function cell(polygon: Polygon, label: string, base: Field): Cell {
  return { polygon, label, base, figure: base, fields: [base] }
}
const splitLabels: Record<string, [string, string]> = {
  Parti: ['Gauche', 'Droite'],
  Coupé: ['Haut', 'Bas'],
  Tranché: ['Haut gauche', 'Bas droit'],
  Taillé: ['Haut droit', 'Bas gauche'],
}
function quarterCells(p: Polygon): Cell[] {
  const upper = clip(p, horizontal, -1),
    lower = clip(p, horizontal)
  return [
    cell(clip(upper, vertical, -1), 'Haut gauche', 0),
    cell(clip(upper, vertical), 'Haut droit', 1),
    cell(clip(lower, vertical, -1), 'Bas gauche', 1),
    cell(clip(lower, vertical), 'Bas droit', 0),
  ]
}
function fieldCells(p: Polygon, partition: string, shape: string): Cell[] {
  if (partition === 'Uni') return [cell(p, 'Centre', 0)]
  if (partition === 'Écartelé') return quarterCells(p)
  if (partition === 'Chevron') {
    const { left, right } = chevron(shape)
    return [
      cell(clip(clip(p, vertical, -1), left, -1), 'Haut gauche', 0),
      cell(clip(clip(p, vertical), right, -1), 'Haut droit', 0),
      cell(clip(clip(p, left), right), 'Pointe', 1),
    ]
  }
  const labels = splitLabels[partition],
    line = divides[partition]
  return [cell(clip(p, line, -1), labels[0], 0), cell(clip(p, line), labels[1], 1)]
}
function triangleCells(p: Polygon, flipped: boolean): Cell[] {
  const top = clip(p, horizontal, -1),
    bottom = clip(p, horizontal)
  return flipped
    ? [
        cell(top, 'Haut', 0),
        cell(clip(bottom, vertical, -1), 'Bas gauche', 1),
        cell(clip(bottom, vertical), 'Bas droit', 1),
      ]
    : [
        cell(clip(top, vertical, -1), 'Haut gauche', 0),
        cell(clip(top, vertical), 'Haut droit', 0),
        cell(bottom, 'Pointe', 1),
      ]
}
function centroid(p: Polygon): Point {
  let area = 0,
    x = 0,
    y = 0
  for (let i = 0; i < p.length; i++) {
    const a = p[i],
      b = p[(i + 1) % p.length],
      cross = a[0] * b[1] - b[0] * a[1]
    area += cross
    x += (a[0] + b[0]) * cross
    y += (a[1] + b[1]) * cross
  }
  return [x / (3 * area), y / (3 * area)]
}
// With four figures on a diagonal, divide each triangle along its long direction.
function doubleCells(fields: Cell[], partition: string): Cell[] {
  const axes: Record<string, Point> = {
    Parti: [0, 1],
    Coupé: [1, 0],
    Tranché: [1, -1.1],
    Taillé: [1, 1.1],
  }
  const axis = axes[partition]
  return fields.flatMap((f) => {
    const [x, y] = centroid(f.polygon),
      line: Line = [axis[0], axis[1], -axis[0] * x - axis[1] * y]
    const parts = partition === 'Parti' ? ['haut', 'bas'] : ['gauche', 'droite']
    return [
      cell(clip(f.polygon, line, -1), `${f.label} · ${parts[0]}`, f.base),
      cell(clip(f.polygon, line), `${f.label} · ${parts[1]}`, f.base),
    ]
  })
}
function placedCells(shape: string, partition: string, layout: Layout): Cell[] {
  const p = envelopes[shape],
    fields = fieldCells(p, partition, shape)
  if (layout === automatic) return fields
  if (layout === doubled) return doubleCells(fields, partition)
  if (layout === firstOnly || layout === secondOnly) {
    return fields
      .filter((c) => c.base === (layout === firstOnly ? 0 : 1))
      .map((c) => ({ ...c, base: 0 }))
  }
  let custom: Cell[]
  switch (layout) {
    case centre:
      custom = [cell(p, 'Centre', 0)]
      break
    case across:
      custom = fieldCells(p, 'Parti', shape)
      break
    case stacked:
      custom = fieldCells(p, 'Coupé', shape)
      break
    case quarters:
      custom = quarterCells(p)
      break
    default:
      custom = triangleCells(p, layout === inverted)
  }
  // Older compositions could combine a fixed pattern with any partition.
  for (const c of custom) {
    if (partition === 'Uni') c.fields = [0]
    else
      c.fields = [
        ...new Set(fields.filter((f) => overlaps(c.polygon, f.polygon)).flatMap((f) => f.fields)),
      ]
  }
  return custom
}
function overlaps(subject: Polygon, other: Polygon) {
  let result = subject
  for (let i = 0; i < other.length && result.length >= 3; i++) {
    const [x, y] = other[i],
      [u, v] = other[(i + 1) % other.length]
    result = clip(result, [y - v, u - x, (v - y) * x - (u - x) * y])
  }
  const area = result.reduce((a, p, i) => {
    const q = result[(i + 1) % result.length]
    return a + p[0] * q[1] - p[1] * q[0]
  }, 0)
  return area > 0.01
}
export function placement(
  shape: string,
  partition: string,
  layout: Layout,
  mode: Distribution = 'Par champ',
): Cell[] {
  const cells = placedCells(shape, partition, layout)
  const seen = new Set<Field>(),
    oneBase = cells.every((c) => c.base === cells[0].base)
  let next = 2
  for (const [i, c] of cells.entries()) {
    if (mode === 'Par champ') c.figure = c.base
    else if (mode !== 'Chaque emplacement') c.figure = 0
    else if (oneBase) c.figure = i
    else c.figure = seen.has(c.base) ? next++ : c.base
    seen.add(c.base)
  }
  return cells
}

export function distributionChoices(cells: Cell[]): readonly Distribution[] {
  const distinct = new Set(cells.flatMap((c) => c.fields))
  return distinct.size === 2 && cells.every((c) => c.fields.length === 1)
    ? distributions
    : distributions.filter((v) => v !== counterchanged)
}

type Bounds = { x: number; y: number; width: number; height: number; visibleSpan: number }
const measurements = new Map<string, Bounds>()
// Extremes of a cubic Bézier occur at an endpoint or a zero of its derivative.
function cubicExtremes(p: number, q: number, r: number, s: number) {
  const a = -p + 3 * q - 3 * r + s,
    b = 2 * (p - 2 * q + r),
    c = q - p
  const roots =
    a === 0
      ? b === 0
        ? []
        : [-c / b]
      : [
          (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a),
          (-b - Math.sqrt(b * b - 4 * a * c)) / (2 * a),
        ]
  return [
    s,
    ...roots
      .filter((t) => t > 0 && t < 1)
      .map((t) => {
        const u = 1 - t
        return u ** 3 * p + 3 * u ** 2 * t * q + 3 * u * t ** 2 * r + t ** 3 * s
      }),
  ]
}
function drawingBounds(d: string): Bounds {
  const cached = measurements.get(d)
  if (cached) return cached
  // All catalogue engravings use absolute M, L and C commands. Their control polygon
  // encloses the ink, including the space occupied when the motif is reflected.
  const numbers = d.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  for (let i = 0; i < numbers.length; i += 2) {
    left = Math.min(left, numbers[i])
    right = Math.max(right, numbers[i])
    top = Math.min(top, numbers[i + 1])
    bottom = Math.max(bottom, numbers[i + 1])
  }
  // Sizing uses the curve itself. Fitting still uses the conservative bounds above.
  const min = [Infinity, Infinity],
    max = [-Infinity, -Infinity],
    point = [0, 0]
  for (const [, command, args] of d.matchAll(/([MLC])([^A-Za-z]*)/g)) {
    const coords = args.match(/-?\d+(?:\.\d+)?/g)!.map(Number)
    for (let i = 0; i < coords.length; i += command === 'C' ? 6 : 2) {
      for (let axis = 0; axis < 2; axis++) {
        const k = i + axis
        const extrema =
          command === 'C'
            ? cubicExtremes(point[axis], coords[k], coords[k + 2], coords[k + 4])
            : [coords[k]]
        min[axis] = Math.min(min[axis], ...extrema)
        max[axis] = Math.max(max[axis], ...extrema)
        point[axis] = extrema[0]
      }
    }
  }
  const bounds = {
    x: (left + right) / 2,
    y: (top + bottom) / 2,
    width: right - left + 2,
    height: bottom - top + 2,
    visibleSpan: Math.max(max[0] - min[0], max[1] - min[1]) + 1.7,
  }
  measurements.set(d, bounds)
  return bounds
}
export function fitFigure(c: Cell, d: string, size: 'Petite' | 'Moyenne' | 'Grande') {
  const ink = drawingBounds(d),
    p = c.polygon,
    [cx, cy] = centroid(p)
  const edges = p.flatMap(([x, y], i) => {
    const [u, v] = p[(i + 1) % p.length],
      len = Math.hypot(u - x, v - y)
    if (len < 0.001) return []
    const nx = (y - v) / len,
      ny = (u - x) / len
    return [{ x, y, nx, ny, r: (Math.abs(nx) * ink.width + Math.abs(ny) * ink.height) / 2 }]
  })
  const maxScale = (x: number, y: number) =>
    Math.min(...edges.map((e) => ((x - e.x) * e.nx + (y - e.y) * e.ny - 2.7) / e.r))
  const longest = Math.max(ink.width, ink.height)
  let x = cx,
    y = cy,
    scale = maxScale(cx, cy),
    score = scale * longest
  const xs = p.map((a) => a[0]),
    ys = p.map((a) => a[1])
  const right = Math.max(...xs),
    bottom = Math.max(...ys)
  for (let px = Math.ceil(Math.min(...xs)); px < right; px += 2) {
    for (let py = Math.ceil(Math.min(...ys)); py < bottom; py += 2) {
      const capacity = maxScale(px, py),
        merit = capacity * longest - 0.55 * Math.hypot(px - cx, py - cy)
      if (merit > score) {
        x = px
        y = py
        scale = capacity
        score = merit
      }
    }
  }
  return { x, y, scale: scale * { Petite: 0.64, Moyenne: 0.83, Grande: 1 }[size], ink }
}
