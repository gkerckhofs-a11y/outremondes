import * as T from 'three'

// Table de Ronce. All relief, inscriptions and architectural details are
// generated locally, so the model needs no image files or remote resources.
export function makeTerrain() {
  const group = new T.Group()
  group.name = 'Les hauts plateaux de Ronce'
  const pi = Math.PI,
    tau = pi * 2,
    sin = Math.sin,
    cos = Math.cos
  const RX = 11.55,
    RZ = 7.7
  let seed = 975461
  const rng = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const range = (a, b) => a + (b - a) * rng()
  const pick = (a) => a[Math.floor(rng() * a.length)]
  const clamp = (x) => Math.max(0, Math.min(1, x))
  const smooth = (x) => {
    x = clamp(x)
    return x * x * (3 - 2 * x)
  }
  const ivory = 0xe7bf94,
    ochre = 0xb96e3d,
    sandstone = 0xd89252,
    bronze = 0xac6a39
  const golden = 0xf1ba64,
    bright = 0xffdc81,
    ink = 0x101c2c,
    navy = 0x20344a,
    turquoise = 0x86e3eb
  const batches = {},
    shades = new Map()
  function batch(name, material) {
    return (batches[name] = { name, material, p: [], c: [], uv: [] })
  }
  const terrain = batch('Terre rouge', new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }))
  const clay = batch('Grès et porphyre', new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }))
  const stone = batch('Pierre de la cité', new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }))
  const metal = batch(
    'Bronze patiné',
    new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.37, roughness: 0.43, side: T.DoubleSide }),
  )
  const gild = batch(
    'Filets d’or',
    new T.MeshStandardMaterial({
      vertexColors: true,
      metalness: 0.48,
      roughness: 0.32,
      side: T.DoubleSide,
      emissive: 0x44260a,
      emissiveIntensity: 0.42,
    }),
  )
  const light = batch(
    'Lumières des galeries',
    new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false }),
  )
  const shade = (c) => {
    if (!shades.has(c)) shades.set(c, new T.Color(c))
    return shades.get(c)
  }
  function tri(b, a, d, e, col, m = 1) {
    b.p.push(...a, ...d, ...e)
    const { r, g, b: bl } = shade(col)
    for (let i = 0; i < 3; i++) b.c.push(r * m, g * m, bl * m)
  }
  function quad(b, a, d, e, f, col, m = 1) {
    tri(b, a, d, e, col, m)
    tri(b, a, e, f, col, m)
  }
  function frustum(b, x, y, z, rx, rz, h, top, col, n = 10, cap = true, rot = pi / 8) {
    const p = (a, r, k) => [x + rx * r * cos(a + rot), y + k, z + rz * r * sin(a + rot)]
    for (let i = 0; i < n; i++) {
      const t = (i * tau) / n,
        t1 = ((i + 1) * tau) / n
      const a = p(t, 1, 0),
        d = p(t1, 1, 0),
        e = p(t1, top, h),
        f = p(t, top, h)
      if (!top) tri(b, a, f, d, col)
      else {
        quad(b, a, f, e, d, col)
        if (cap) tri(b, [x, y + h, z], e, f, col)
      }
    }
  }
  function box(b, x, y, z, w, h, d, col, a = 0, base = false) {
    const pt = (i, j, k) => [
      x + (cos(a) * i * w) / 2 - (sin(a) * k * d) / 2,
      y + j * h,
      z + (sin(a) * i * w) / 2 + (cos(a) * k * d) / 2,
    ]
    const p = [pt(-1, 0, -1), pt(1, 0, -1), pt(1, 0, 1), pt(-1, 0, 1)]
    const t = p.map((v) => [v[0], v[1] + h, v[2]])
    for (let i = 0; i < 4; i++) quad(b, p[i], t[i], t[(i + 1) % 4], p[(i + 1) % 4], col)
    quad(b, t[3], t[2], t[1], t[0], col)
    if (base) quad(b, ...p, col)
  }
  // Coordinates use atlas units rather than pixels, with +Z toward the visitor.
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas')
  let ctx
  if (canvas) {
    canvas.width = 1536
    canvas.height = 1024
    ctx = canvas.getContext('2d')
    const s = canvas.width / (2 * RX)
    ctx.setTransform(s, 0, 0, s, canvas.width * 0.5, canvas.height * 0.5)
    const g = ctx.createRadialGradient(-1.6, -0.6, 0.5, 0, 0, 12.5)
    g.addColorStop(0, '#cb7951')
    g.addColorStop(0.38, '#b76346')
    g.addColorStop(0.7, '#a04d38')
    g.addColorStop(1, '#652e2a')
    ctx.fillStyle = g
    ctx.fillRect(-12, -8, 24, 16)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
  }
  function wash(x, z, w, d, color, rot = 0) {
    if (!ctx) return
    ctx.save()
    ctx.translate(x, z)
    ctx.rotate(rot)
    ctx.scale(w, d)
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    gradient.addColorStop(0, color)
    gradient.addColorStop(1, 'transparent')
    ctx.fillStyle = gradient
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  function stroke(points, w, col, dash = []) {
    if (!ctx) return
    ctx.beginPath()
    for (const [x, z] of points) ctx.lineTo(x, z)
    ctx.setLineDash(dash)
    ctx.strokeStyle = col
    ctx.lineWidth = w
    ctx.stroke()
  }
  function sand() {
    // Layered alluvium and a dry channel scored into the ochre dust.
    for (let i = 0; i < 580; i++)
      wash(
        range(-12, 12),
        range(-8, 8),
        range(0.18, 2.1),
        range(0.08, 0.72),
        pick(['#ffce8b45', '#7d25252b', '#73301e31', '#ffab5f3c']),
        range(-0.55, 0.18),
      )
    const path = (fn, n = 360) => Array.from({ length: n + 1 }, (_, i) => fn((i * 2) / n - 1))
    const brookAt = (t) => 1.13 * sin(4 * t) + 0.64 * sin(9 * t + 2) + 0.18 * cos(22 * t) + 0.06 * sin(52 * t)
    const brook = path((t) => [brookAt(t) + range(-0.027, 0.027), t * 8])
    const channel = (p, scale) => {
      for (const [w, col] of [
        [0.85, '#ffe2a12b'],
        [0.41, '#ffe8b655'],
        [0.28, '#813624b0'],
        [0.17, '#682a1fb0'],
        [0.085, '#bf7550de'],
        [0.036, '#ffe4a8ba'],
      ])
        stroke(p, w * scale, col)
      for (const [x, z] of p) wash(x + range(-0.13, 0.14), z, 0.25 * scale, 0.14 * scale, '#ffd89120')
    }
    channel(
      path((t) => {
        const z = 3.8 + 0.91 * sin(2 * t) + 0.42 * cos(7 * t) + 0.21 * sin(14 * t) + 0.03 * sin(31 * t)
        const x = t * 4.29 + 5.71
        return [x + smooth(-t) * (brookAt(z / 8) - 1.42), z]
      }, 230),
      0.64,
    )
    channel(brook, 1)
    const roadway = (p, s = 1) => {
      stroke(p, 0.13 * s, '#7b3826bc')
      stroke(p, 0.08 * s, '#e1a966')
      stroke(p, 0.024 * s, '#80402aaf')
    }
    const roadAt = (x) =>
      1.1 * sin((4.5 * x) / 11.5 + 0.2) + 0.32 * sin((11 * x) / 11.5) + 0.1 * cos((18 * x) / 11.5)
    roadway(path((t) => [11.5 * t, roadAt(11.5 * t)]))
    roadway(
      path((t) => {
        const x = 3 + 0.42 * sin(t * 4) + 0.94 * sin(2 * t)
        return [x, -1.42 + 2.35 * t + smooth(t) * (roadAt(x) - 0.93)]
      }, 100),
      0.9,
    )
    roadway(
      path((t) => {
        const x = -6.3 + 1.35 * sin(t * 2) + 0.26 * sin(8 * t)
        return [x, -1.8 + 2.8 * t + smooth(t) * (roadAt(x) - 1)]
      }, 110),
      0.75,
    )
    for (let i = 0; i < 41000; i++) {
      const x = range(-12, 12),
        z = range(-8, 8),
        r = range(0.006, 0.032)
      if (ctx) {
        ctx.fillStyle = pick(['#3f180e36', '#ffcd8032', '#ffdfb845'])
        ctx.fillRect(x, z, r * 1.6, r)
      }
    }
    // A printed hex grid, compass and surveying dashes under the miniatures.
    const r = 0.68
    for (let j = -9; j <= 9; j++)
      for (let i = -11; i < 12; i++) {
        const x = (i + (j % 2) * 0.5) * Math.sqrt(3) * r,
          z = j * r * 1.5
        const pts = [0, 1, 2, 3].map((k) => [x + sin((k * pi) / 3) * r, z + cos((k * pi) / 3) * r])
        stroke(pts, 0.012, '#ffd8966f')
        stroke(
          [
            [x - 0.028, z + r],
            [x + 0.028, z + r],
          ],
          0.021,
          '#ffecb88e',
        )
      }
    for (const rad of [2.28, 2.35, 4.14, 6.42]) {
      const ring = path((t) => [cos(t * pi) * rad, sin(t * pi) * rad], 160)
      stroke(ring, rad < 3 ? 0.014 : 0.011, '#ffecac7f', rad === 2.35 ? [] : [0.065, 0.07])
    }
    for (let i = 0; i < 36; i++) {
      const a = (i * pi) / 18
      stroke(
        [
          [cos(a) * 2.22, sin(a) * 2.22],
          [cos(a) * (i % 3 ? 2.36 : 2.5), sin(a) * (i % 3 ? 2.36 : 2.5)],
        ],
        0.023,
        '#ffdc9bb8',
      )
    }
  }
  sand()
  function ground(x, z) {
    const ridge = Math.max(smooth((Math.abs(z) - 3.02) / 1.57), smooth((Math.abs(x) - 9.16) / 1.2))
    const taper = 1 - smooth((Math.hypot(x / RX, z / RZ) - 0.91) / 0.089)
    return (
      taper *
      (0.006 * sin(x * 2 + z) * cos(z * 2) +
        ridge *
          (0.105 +
            0.052 * sin(2.6 * x) * cos(z * 2.9) +
            0.062 * cos(x * 3.4 + z * 2.2) +
            0.032 * sin(x * 11 + z * 8)))
    )
  }
  function floorMesh() {
    const n = 96,
      m = 64,
      points = []
    for (let j = 0; j <= m; j++)
      for (let i = 0; i <= n; i++) {
        const inner = i * j * (n - i) * (m - j)
        const u = ((i + (inner ? range(-0.24, 0.24) : 0)) * 2) / n - 1
        const v = ((j + (inner ? range(-0.24, 0.24) : 0)) * 2) / m - 1
        const x = RX * u * Math.sqrt(1 - v * v * 0.5),
          z = RZ * v * Math.sqrt(1 - u * u * 0.5)
        points.push([x, ground(x, z), z])
      }
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        const k = j * (n + 1) + i
        const a = points[k],
          b = points[k + 1],
          c = points[k + n + 2],
          d = points[k + n + 1]
        const tint = range(0.945, 1.045)
        const one = (a, b, c) => {
          tri(terrain, a, b, c, ctx ? 0xffffff : 0xc27241, tint)
          for (const [x, _, z] of [a, b, c]) terrain.uv.push(0.5 + (0.5 * x) / RX, 0.5 - (0.5 * z) / RZ)
        }
        if (rng() < 0.5) {
          one(a, d, c)
          one(a, c, b)
        } else {
          one(d, c, b)
          one(d, b, a)
        }
      }
  }
  floorMesh()

  // Stacked ledges have an irregular footprint, sharp joints and broken scree.
  function mesa(x, z, w, d, h, n = 15, level = false) {
    wash(x + 0.1 * h, z + 0.085 * h, w * 1.53, d * 1.6, '#401414d9')
    wash(x + 0.17 * h, z + 0.09 * h, w * 1.12, d * 1.15, '#2e1412b6')
    const drift = range(-0.15, 0.15),
      spin = range(-1, 1),
      a0 = range(0, 3)
    const radial = Array.from({ length: n }, () => range(0.88, 1.13))
    let last
    const strata = [
      [-0.04, 1.08, 0x99533c],
      [0.16, 0.83, 0xb96542],
      [0.27, 0.68, 0x884530],
      [0.31, 0.69, 0xd3854c],
      [0.39, 0.62, 0x71322b],
      [0.65, 0.58, 0x9c4333],
      [0.69, 0.59, 0x742f2a],
      [0.73, 0.54, 0xc96a40],
      [0.96, 0.5, 0xa44b32],
      [1, 0.45, 0xda8050],
    ]
    if (level) for (const l of strata) l[1] = 0.5 + 0.54 * l[1]
    if (h < 0.84) strata.splice(3, 4)
    for (let row = 0; row < strata.length; row++) {
      const [rt, rr, c] = strata[row]
      const t = rt + 0.069 * sin(x * 5.2 + z) * sin(pi * rt * 2.7) * (1 - rt)
      const r = rr + (level ? 0 : 0.19 * cos(z * 7.9 + x + 1.12 * rt) * rt)
      const ring = []
      for (let i = 0; i < n; i++) {
        const a = (tau * i) / n + a0
        const u =
          (level ? 0.97 + 0.03 * radial[i] : radial[i] + 0.063 * sin(i * 7.8 + spin)) * (r + range(-0.028, 0.028))
        const v = level ? 0 : drift * t
        const alt = t < 0 ? -0.042 : t * h + (level ? 0 : h * (0.03 * sin(a * 3 + spin) + range(-0.021, 0.021)))
        ring.push([x + w * (u * cos(a) + v), alt, z + d * u * sin(a)])
      }
      if (last)
        for (let i = 0; i < n; i++) {
          const k = (i + 1) % n,
            tint = range(0.82, 1.21) * (radial[i] > 0.95 ? 1 : 0.7) * (0.82 + 0.24 * sin(i * 22.2 + x))
          tri(clay, last[i], ring[i], ring[k], c, tint)
          tri(clay, last[i], ring[k], last[k], c, tint * range(0.87, 1.07))
        }
      last = ring
    }
    for (let i = 0; i < n; i++)
      tri(clay, [x, h + 0.01, z], last[(i + 1) % n], last[i], level ? 0xc8804d : 0xe8935b, range(0.8, 1.09))
  }
  const mounds = [
    [-6.25, -4.46, 2.0, 1.25, 2.45, 25],
    [-7.47, -3.93, 0.99, 0.8, 1.52, 17],
    [-5.71, -4.86, 1.14, 1.07, 3.04, 18],
    [-4.8, -4.04, 0.8, 0.82, 1.8],
    [-3.76, -5.43, 1.06, 1.17, 1.91],
    [-3.29, -5.17, 0.54, 0.75, 2.31],
    [-2.4, -5.89, 0.59, 0.79, 1.46],
    [-1.88, -5.98, 0.44, 0.63, 2.07],
    [-8.67, -3.65, 1.04, 0.67, 0.95],
    [-9.26, -3.29, 0.58, 0.36, 0.95],
    [-10.26, -1.45, 0.88, 1.07, 0.75],
    [-10.21, 0.38, 0.54, 0.95, 0.6],
    [-2.9, -4.01, 1.07, 0.77, 0.71],
    [-2.2, -3.66, 0.57, 0.45, 0.54],
    [5.81, -4.14, 1.42, 1.1, 1.69, 18],
    [6.82, -4.15, 1.06, 0.87, 2.41, 19],
    [7.6, -3.93, 0.68, 0.77, 1.17],
    [8.49, -3.32, 0.81, 0.41, 0.69],
    [9.99, -1.99, 0.66, 1.05, 1.38],
    [10.49, -0.73, 0.61, 0.8, 0.85],
    [10.33, 1.59, 0.78, 1.17, 1.43],
    [9.91, 2.22, 0.47, 0.8, 1.81],
    [8.52, 3.76, 1.1, 0.71, 0.71],
    [7.28, 4.6, 0.98, 0.79, 1.01],
    [6.32, 4.6, 0.65, 0.64, 0.65],
    [4.62, 5.51, 1.37, 0.88, 0.68],
    [-6.78, 4.7, 1.29, 0.9, 0.98],
    [-5.68, 4.82, 0.81, 0.94, 0.76],
    [-8.1, 3.75, 0.91, 0.7, 0.76],
    [-8.75, 3.47, 0.76, 0.53, 0.97],
    [-7.58, 3.74, 0.72, 0.68, 1.42],
    [-4.33, 5.42, 1.31, 1.02, 0.58],
    [-2.84, 6.4, 0.85, 0.75, 0.45],
    [1.32, 6.25, 1.34, 0.64, 0.41],
    [2.67, 6.04, 0.55, 0.72, 0.46],
  ]
  for (const a of mounds) mesa(...a)
  mesa(2.23, -4.94, 2.58, 1.58, 1.68, 32, true)
  mesa(4.36, -4.15, 1.34, 1.01, 1.04, 18, true)
  mesa(0.56, -4.08, 1.41, 0.84, 0.83, 18, true)
  for (const [x, z, rx, rz] of mounds) {
    for (let i = 0; i < 12; i++) {
      const a = range(0, tau),
        r = range(0.84, 1.46),
        size = range(0.034, 0.23)
      const px = x + rx * cos(a) * r,
        pz = z + rz * sin(a) * r
      if (Math.hypot(px / RX, pz / RZ) > 0.95 || (Math.abs(px) < 9.29 && Math.abs(pz) < 3.05)) continue
      const py = ground(px, pz) - 0.05
      wash(px + 0.02, pz + 0.03, size * 2.2, size * 1.7, '#401815be')
      frustum(
        clay,
        px,
        py,
        pz,
        size,
        size * range(0.5, 1.1),
        size * range(0.75, 1.76),
        range(0.32, 0.68),
        pick([0xa34b2b, 0xb05532, 0xc57844, 0xd3854e]),
        5,
        true,
        a,
      )
    }
  }
  // Eroded flutes and little pinnacles, clustered on the high cliffs.
  for (const [x, z, r, d, h] of mounds) {
    if (h < 0.95) continue
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * pi + range(-0.16, 0.16)
      const u = x + r * cos(a) * 0.56,
        v = z + d * sin(a) * 0.51
      if ((Math.abs(v) < 3.15 && Math.abs(u) < 9.36) || Math.hypot(u / RX, v / RZ) > 0.95) continue
      const w = range(0.085, 0.18) * r
      const y = h * range(0.47, 1.06)
      frustum(clay, u, 0.07, v, w, w * 0.91, y, 0.36, pick([0x9a452d, 0x903c2d, 0xb8573a]), 6, false, a)
      frustum(clay, u, y + 0.066, v, w * 0.37, w * 0.326, 0.02, 0.66, 0xdd8a53, 6, true, a)
      frustum(clay, u, 0.01, v, w * 1.72, w * 1.72, y * 0.33, 0.57, 0xbe6342, 6, false, a)
    }
  }
  // The aerodrome and main domed court overlook the ford.
  function dome(x, y, z, r, h) {
    const n = r > 0.35 ? 20 : 10
    frustum(gild, x, y, z, r * 1.03, r * 1.03, 0.047, 1, bright, n, false)
    for (let i = 0; i < 5; i++) {
      const a = ((i / 5) * pi) / 2,
        b = (((i + 1) / 5) * pi) / 2
      frustum(
        gild,
        x,
        y + 0.04 + h * sin(a),
        z,
        r * cos(a),
        r * cos(a),
        h * (sin(b) - sin(a)),
        i === 4 ? 0 : cos(b) / cos(a),
        i < 1 ? bronze : golden,
        n,
        false,
      )
    }
    frustum(gild, x, y + 0.04 + h, z, r * 0.087, r * 0.087, r * 0.68, 0, bright, 6, false)
  }
  function tower(x, y, z, r, h) {
    const n = r > 0.32 ? 16 : 9
    frustum(stone, x, y, z, r * 1.07, r * 1.07, h * 0.7, 0.91, ivory, n, false)
    frustum(metal, x, y + h * 0.68, z, r * 1.08, r * 1.08, h * 0.08, 1.08, bronze, n, false)
    frustum(stone, x, y + h * 0.76, z, r, r, h * 0.25, 1, ink, n, true)
    for (let i = 0; i < n; i++) {
      const a = (tau * i) / n
      box(stone, x + r * cos(a), y + h * 0.75, z + r * sin(a), r * 0.16, h * 0.28, r * 0.18, ivory, a)
      const b = a + pi / n
      box(light, x + 1.01 * r * cos(b), y + h * 0.78, z + 1.01 * r * sin(b), 0.028, h * 0.165, r * 0.1, bright, b)
    }
    dome(x, y + h, z, r * 1.16, r * 0.86)
  }
  function building(x, y, z, w, d, h) {
    box(stone, x, y, z, w, h, d, pick([ivory, 0xf6c48a, 0xe7a55e]))
    box(metal, x, y + h - 0.05, z, w + 0.055, 0.07, d + 0.055, bronze)
    box(stone, x, y + h + 0.02, z, w * 0.76, 0.05, d * 0.75, sandstone)
    const n = Math.max(1, Math.floor(w / 0.13))
    for (let i = 0; i < n; i++) {
      const px = x - w * 0.5 + (w * (i + 0.5)) / n
      const color = pick([bright, 0xffcb66, 0x60321b])
      quad(
        color === 0x60321b ? stone : light,
        [px - 0.025, y + h * 0.39, z + d / 2 + 0.006],
        [px + 0.025, y + h * 0.39, z + d / 2 + 0.006],
        [px + 0.025, y + h * 0.69, z + d / 2 + 0.006],
        [px - 0.025, y + h * 0.69, z + d / 2 + 0.006],
        color,
      )
    }
  }
  frustum(stone, 2.2, 1.635, -4.96, 2, 1.18, 0.21, 0.98, ochre, 32)
  frustum(gild, 2.2, 1.82, -4.96, 2.04, 1.22, 0.05, 1, golden, 32)
  frustum(stone, 2.2, 1.87, -4.96, 1.94, 1.14, 0.11, 1, sandstone, 32)
  for (let i = 0; i < 36; i++) {
    const a = (tau * i) / 36
    box(stone, 2.2 + 1.88 * cos(a), 1.87, -4.96 + 1.08 * sin(a), 0.13, 0.185, 0.115, ivory, a)
  }
  building(2.2, 1.98, -5.27, 1.67, 0.9, 0.52)
  building(2.2, 1.98, -4.63, 1.06, 0.53, 0.48)
  tower(2.2, 2.5, -5.13, 0.47, 0.74)
  tower(1.05, 1.98, -5.24, 0.245, 0.78)
  tower(3.35, 1.98, -5.24, 0.245, 0.78)
  for (const i of [-1, 1]) {
    building(2.2 + i * 0.97, 1.98, -4.55, 0.62, 0.55, 0.42)
    tower(2.2 + i * 0.58, 1.98, -4.5, 0.141, 0.71)
    const x = 2.2 + i * 1.62
    frustum(stone, x, 1.96, -5.08, 0.14, 0.14, 0.86, 0.54, ivory, 6)
    frustum(gild, x, 2.83, -5.08, 0.17, 0.17, 0.16, 0.51, golden, 8)
    frustum(gild, x, 2.99, -5.08, 0.073, 0.073, 0.77, 0, bright, 6)
    box(light, x, 2.99, -5.08, 0.08, 0.095, 0.08, turquoise)
  }
  box(metal, 2.2, 1.91, -4.27, 0.28, 0.51, 0.21, ink)
  for (let j = 0; j < 14; j++)
    box(stone, 2.2, 0.142 * j, -3.01 - 0.088 * j, 0.68, 0.161, 0.14, j % 4 ? ivory : golden)
  for (const [x, z, r, h] of [
    [4.4, -4.18, 0.8, 1.04],
    [0.58, -4.08, 0.68, 0.83],
  ]) {
    frustum(metal, x, h - 0.035, z, r, r, 0.1, 1, navy, 14)
    frustum(gild, x, h + 0.065, z, r * 1.06, r * 1.06, 0.07, 1, golden, 14)
    frustum(metal, x, h + 0.134, z, r * 0.93, r * 0.93, 0.02, 1, ink, 14)
    frustum(light, x, h + 0.155, z, r * 0.66, r * 0.66, 0.005, 1, turquoise, 14)
    frustum(metal, x, h + 0.161, z, r * 0.59, r * 0.59, 0.01, 1, navy, 14)
    for (let i = 0; i < 3; i++) building(x + (i - 1) * 0.33, h + 0.16, z - 0.41, 0.27, 0.25, range(0.12, 0.38))
  }
  for (let i = 0; i < 18; i++) {
    const a = (pi * (i + 0.5)) / 18
    const px = 2.2 + 1.95 * cos(a),
      pz = -4.96 + 1.15 * sin(a)
    if (Math.abs(px - 2.2) < 0.29) continue
    box(stone, px, 1.19, pz, 0.235, 0.48, 0.263, 0x996145, a)
    box(metal, px + 0.12 * cos(a), 1.25, pz + 0.12 * sin(a), 0.045, 0.43, 0.142, ink, a)
    box(light, px + 0.148 * cos(a), 1.52, pz + 0.148 * sin(a), 0.017, 0.043, 0.115, 0xffac47, a)
    box(gild, px, 1.62, pz, 0.31, 0.08, 0.314, golden, a)
  }
  for (const [x, z] of [
    [-5.03, -4.31],
    [-4.15, -3.56],
    [5.41, -3.55],
    [7.9, -3.78],
    [-3.67, -4.13],
    [4.32, -3.06],
  ]) {
    for (let i = 0; i < 6; i++)
      building(x + range(-0.39, 0.39), 0.08, z + range(-0.3, 0.16), 0.235, 0.22, range(0.18, 0.47))
  }
  // Slim viaduct, a raised landing ring and navigational lights.
  function viaduct(x, z, tx, tz, y, n) {
    const len = Math.hypot(tx - x, tz - z),
      a = Math.atan2(tz - z, tx - x)
    box(metal, (x + tx) / 2, y, (z + tz) / 2, len, 0.085, 0.24, navy, a)
    for (const i of [-1, 1])
      box(
        gild,
        (x + tx) / 2 - i * 0.118 * sin(a),
        y + 0.08,
        (z + tz) / 2 + i * 0.118 * cos(a),
        len,
        0.04,
        0.025,
        golden,
        a,
      )
    for (let i = 0; i <= n; i++) {
      const px = x + ((tx - x) * i) / n,
        pz = z + ((tz - z) * i) / n
      frustum(stone, px, 0.05, pz, 0.106, 0.125, y, 0.62, ochre, 6, false)
      box(stone, px, y - 0.12, pz, 0.19, 0.12, 0.275, ivory, a)
      box(light, px, y + 0.125, pz, 0.053, 0.052, 0.056, turquoise)
    }
  }
  viaduct(-2.87, -4.72, 0.35, -4.1, 0.78, 7)
  viaduct(4.79, -4.17, 6.43, -4.21, 0.85, 4)
  // Bronzed celestial instrument on a fluted midnight-blue plinth.
  const steps = 168
  const rim = (a, r, y) => [RX * r * cos(a), y, RZ * r * sin(a)]
  const ring = (r1, y1, r2, y2, c, b = metal) => {
    for (let i = 0; i < steps; i++) {
      const a = (tau * i) / steps,
        an = (tau * (i + 1)) / steps
      quad(b, rim(a, r1, y1), rim(an, r1, y1), rim(an, r2, y2), rim(a, r2, y2), c)
    }
  }
  ring(0.97, -0.012, 1, -0.005, bronze)
  ring(0.994, -0.005, 1.001, 0.069, golden, gild)
  ring(1.001, 0.069, 1.004, 0.069, bright, gild)
  ring(1.004, 0.069, 1.006, 0.015, bronze)
  ring(1.006, 0.015, 1.032, 0.015, ink)
  ring(1.032, 0.015, 1.036, 0.027, golden, gild)
  ring(1.036, 0.027, 1.039, -0.055, bronze)
  ring(1.039, -0.055, 1.039, -0.093, bright, gild)
  ring(1.039, -0.093, 1.028, -0.22, bronze)
  ring(1.028, -0.22, 1.019, -0.25, ink)
  ring(1.019, -0.25, 1.019, -0.35, golden, gild)
  ring(1.019, -0.35, 1.015, -0.81, navy)
  ring(1.015, -0.81, 1.022, -0.84, golden, gild)
  ring(1.022, -0.84, 1.022, -0.92, bronze)
  ring(1.022, -0.92, 0.98, -1.07, ink)
  ring(0.98, -1.07, 0.978, -1.125, 0x72bcc6, light)
  ring(0.978, -1.125, 0.944, -1.28, navy)
  ring(0.944, -1.28, 0.938, -1.31, golden, gild)
  ring(0.938, -1.31, 0.84, -1.48, ink)
  for (let i = 0; i < steps; i++)
    tri(metal, [0, -1.48, 0], rim((i * tau) / steps, 0.84, -1.48), rim(((i + 1) * tau) / steps, 0.84, -1.48), ink)
  for (let i = 0; i < 360; i++) {
    const a = (tau * i) / 360,
      d = i % 5 ? 0.0011 : 0.0025,
      u = i % 5 ? 1.022 : 1.009
    quad(
      i % 15 ? gild : light,
      rim(a - d, u, 0.019),
      rim(a + d, u, 0.019),
      rim(a + d, 1.031, 0.019),
      rim(a - d, 1.031, 0.019),
      i % 5 ? golden : bright,
    )
    if (i % 3 === 0) {
      const px = RX * 1.017 * cos(a),
        pz = RZ * 1.017 * sin(a),
        ang = Math.atan2(sin(a) * 1.5, cos(a))
      box(metal, px, -0.817, pz, 0.066, 0.45, 0.059, bronze, ang)
      if (i % 15 === 0) {
        box(gild, px, -0.879, pz, 0.105, 0.62, 0.25, golden, ang)
        box(metal, px, -0.757, pz, 0.141, 0.38, 0.215, ink, ang)
        box(light, px, -0.678, pz, 0.147, 0.22, 0.076, turquoise, ang)
      }
    }
  }
  if (ctx) {
    // Mineral grain on the exposed cliff walls, with iron sediment seams.
    const n = 256,
      pixels = new Uint8Array(n * n * 4)
    for (let j = 0; j < n; j++) {
      const seam = (j % 17 < 2 ? 0.11 : 0) - (j % 29 < 3 ? 0.2 : 0) + range(-0.06, 0.05)
      for (let i = 0; i < n; i++) {
        const f =
          0.84 + seam + 0.065 * sin(i * 0.7 + j * 0.08) + 0.03 * sin(j * 0.64 - i * 0.49) + range(-0.11, 0.1)
        const v = 4 * (i + n * j)
        pixels[v] = Math.min(255, 255 * f)
        pixels[v + 1] = Math.min(255, 255 * (f + seam * 0.68))
        pixels[v + 2] = Math.min(255, 255 * (f + seam * 0.8))
        pixels[v + 3] = 255
      }
    }
    const grain = new T.DataTexture(pixels, n, n)
    grain.wrapS = grain.wrapT = T.RepeatWrapping
    grain.generateMipmaps = true
    grain.minFilter = T.LinearMipmapLinearFilter
    grain.magFilter = T.LinearFilter
    grain.needsUpdate = true
    clay.material.map = grain
    for (let j = 0; j < clay.p.length; j += 3) {
      const x = clay.p[j],
        y = clay.p[j + 1],
        z = clay.p[j + 2]
      clay.uv.push((x + z * 0.63) * 0.8, y * 0.8 + z * 0.074 + x * 0.021)
    }
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    terrain.material.map = map
  }
  for (const b of Object.values(batches)) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(b.c, 3))
    if (b.uv.length) g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2))
    g.computeVertexNormals()
    const mesh = new T.Mesh(g, b.material)
    mesh.name = b.name
    mesh.receiveShadow = b !== light
    group.add(mesh)
  }
  return group
}
