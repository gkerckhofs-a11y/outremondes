import * as T from 'three'

// Imperial clippers. Local forward is +X. The brass waterlines, anechoic bays
// and ivory deck plates share the same chined loft. All geometry is in memory.
const patterns = new Map()
const vertex = (x, y, z) => new T.Vector3(x, y, z)
const tau = Math.PI * 2
const tint = (hex) => new T.Color(hex)
const mix = (x, a, b) => a + (b - a) * x

// Enamels and satin adapted from the published court liveries in lib/court.ts.
// Minor houses retain their own arms against neutral slate.
const liveries = {
  valdrenn: {
    hull: 0x0b5444,
    shade: 0x0b302e,
    rim: 0x157864,
    coat: 0x156557,
    cape: 0x137661,
    field: 0x086050,
    hem: 0x062b25,
    thread: 0xf4c26e,
    halo: 0x8cffe1,
    eye: 0x80e4ff,
  },
  ordan: {
    hull: 0xaa2032,
    shade: 0x4a1424,
    rim: 0xd43a3b,
    coat: 0x911e2c,
    cape: 0xbb2539,
    field: 0xa0172c,
    hem: 0x240e1e,
    thread: 0xf4c26e,
    halo: 0xffaa50,
    eye: 0xff7f37,
  },
  sereim: {
    hull: 0x134e9a,
    shade: 0x112851,
    rim: 0x2479bf,
    coat: 0x134487,
    cape: 0x225bac,
    field: 0x173961,
    hem: 0x0a1632,
    thread: 0xe4bc65,
    halo: 0x75dfff,
    eye: 0xd3f9ff,
  },
  varkhan: {
    hull: 0x781932,
    shade: 0x350f23,
    rim: 0x9d3651,
    coat: 0x66162d,
    cape: 0x8b243c,
    field: 0x751d32,
    hem: 0x290919,
    thread: 0xeae4cf,
    halo: 0xffc7cf,
    eye: 0xff9aab,
  },
  aelys: {
    hull: 0x623d70,
    shade: 0x361c47,
    rim: 0x92578e,
    coat: 0x623d70,
    cape: 0x864374,
    field: 0x774774,
    hem: 0x392340,
    thread: 0xf3e7d2,
    halo: 0xf0bafa,
    eye: 0xffe6ff,
  },
  kryos: {
    hull: 0x273038,
    shade: 0x11151c,
    rim: 0x485763,
    coat: 0x273038,
    cape: 0x374756,
    field: 0x292f35,
    hem: 0x0d131b,
    thread: 0xe5e4d8,
    halo: 0xb1f4ff,
    eye: 0xa6e9ff,
  },
  neutral: {
    hull: 0x485b69,
    shade: 0x202c3b,
    rim: 0x798fa0,
    coat: 0x465b6e,
    cape: 0x667f90,
    field: 0x445667,
    hem: 0x162333,
    thread: 0xd6bf8c,
    halo: 0xf5dfab,
    eye: 0xd4e8f7,
  },
}
export const liveryFor = (house) => (Object.hasOwn(liveries, house) ? liveries[house] : liveries.neutral)

// Keep the texture out of the model cache. Two players can use the same hull
// without sharing their crest, and the renderer can release it on scene exit.
export function makeShip(house = 'valdrenn', hero = true, crest = null) {
  const design = Object.hasOwn(liveries, house) ? house : 'neutral'
  const etched = hero && !crest && (design === 'sereim' || design === 'valdrenn')
  const key = design + (hero ? (etched ? '/gravure' : '/amiral') : '/escorte')
  if (!patterns.has(key)) {
    const pattern = build(design, hero, etched)
    patterns.set(key, pattern)
    pattern.children[0].geometry.addEventListener('dispose', () => {
      if (patterns.get(key) === pattern) patterns.delete(key)
    })
  }
  const ship = patterns.get(key).clone()
  if (hero && crest) {
    const g = new T.BufferGeometry(),
      positions = [],
      uv = []
    // Both face outwards so the rear face never mirrors the House's arms.
    for (const side of [-1, 1]) {
      for (const [u, v] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 0],
        [1, 1],
        [0, 1],
      ]) {
        positions.push(-3.39 + side * (u - 0.5) * 0.51 - 0.18 * v, 0.861 + v * 0.54, side * (0.721 + 0.057 * v))
        uv.push(u, v)
      }
    }
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    ship.add(new T.Mesh(g, new T.MeshBasicMaterial({ map: crest, alphaTest: 0.28 })))
  }
  return ship
}

function build(house, hero, etched) {
  const ship = new T.Group()
  ship.name = house + (hero ? ' · Amiral' : ' · Escorte')
  const palette = liveryFor(house)
  const enamel = tint(palette.hull)
  const shade = tint(palette.shade)
  const enamelLight = tint(palette.rim)
  const navy = tint(0x101b2c),
    iron = tint(0x354557),
    steel = tint(0x8094a6)
  const cream = tint(0xeee4ca),
    porcelain = tint(0xfff9e3),
    stone = tint(0xb7af9c)
  const silver = house === 'varkhan' || house === 'kryos'
  const gilt = tint(silver ? 0xd4e1eb : 0xf6bf5d)
  const brass = tint(silver ? 0x889da9 : 0xba7a38)
  const sand = tint(silver ? 0xf2f6f7 : 0xffde8b)
  const sun = tint(0xffca73),
    ice = tint(0x97eaff),
    white = tint(0xedffff)
  const sets = [
    new T.MeshPhongMaterial({ shininess: 48, specular: 0x55544d, emissive: 0x030403 }),
    new T.MeshPhongMaterial({ shininess: 58, specular: 0xffe6af, emissive: 0x2a1606 }),
    new T.MeshPhongMaterial({ shininess: 20, specular: 0x293446, emissive: 0x010409 }),
    new T.MeshBasicMaterial(),
  ].map((material) => {
    material.vertexColors = true
    material.side = T.DoubleSide
    return { material, positions: [], colors: [] }
  })
  if (hero)
    for (const { material } of sets.slice(0, 3)) {
      // A very fine brushed metal finish and narrow seams in object space.
      material.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying vec3 yard;\n' +
          shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n yard = position;')
        shader.fragmentShader =
          'varying vec3 yard;\n' +
          shader.fragmentShader
            .replace(
              '#include <color_fragment>',
              `
          #include <color_fragment>
          vec3 q = abs(yard);
          float seam = (yard.x*3.1 + q.z*.58 + yard.y*.7);
          float fade = 1.-smoothstep(.06,.3,fwidth(seam));
          float d = abs(fract(seam)-.48);
          float joint = (1.-smoothstep(.005,.026+fwidth(seam),d))*fade;
          float grain = fract(52.982*fract(dot(floor(yard*vec3(57.,260.,230.)),vec3(.067,.093,.198))));
          float tone = .96 + .023*cos(floor(seam+.52)*6.88) - .16*joint + grain*.056;
          diffuseColor.rgb *= tone;
        `,
            )
            .replace(
              '#include <opaque_fragment>',
              `
          float edge = pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),3.);
          outgoingLight += vec3(.12,.18,.27)*edge;
          #include <opaque_fragment>
        `,
            )
      }
    }
  const grain = (c) =>
    c === gilt || c === brass || c === sand
      ? 1
      : c === iron || c === navy || c === steel
        ? 2
        : c === sun || c === ice || c === white
          ? 3
          : 0
  function polygon(points, color, brightness = 1) {
    const { positions: p, colors: rgb } = sets[grain(color)]
    const { r, g, b } = color
    const push = (v) => {
      p.push(v.x, v.y, v.z)
      rgb.push(r * brightness, g * brightness, b * brightness)
    }
    for (let i = 1; i < points.length - 1; i++) {
      push(points[0])
      push(points[i])
      push(points[i + 1])
    }
  }
  function strip(a, b, color, brightness = 1) {
    polygon([a[0], a[1], b[1], b[0]], color, brightness)
  }
  // Faceted gold piping. The diameter stays legible at long focal lengths.
  function pipe(path, radius, color, n = 4) {
    let a,
      cross = vertex(0, 1, 0)
    for (let i = 0; i < path.length; i++) {
      const along = path[Math.min(i + 1, path.length - 1)]
        .clone()
        .sub(path[Math.max(i - 1, 0)])
        .normalize()
      if (Math.abs(along.dot(cross)) > 0.96) cross = vertex(0, 0, 1)
      const normal = along.clone().cross(cross).normalize()
      cross = normal.clone().cross(along).normalize()
      const b = []
      for (let j = 0; j < n; j++) {
        const t = (j * tau) / n
        b.push(
          path[i]
            .clone()
            .addScaledVector(normal, radius * Math.cos(t))
            .addScaledVector(cross, radius * Math.sin(t)),
        )
      }
      if (a)
        for (let j = 0; j < n; j++) {
          const k = (j + 1) % n
          strip([a[j], a[k]], [b[j], b[k]], color)
        }
      if (i === 0) polygon(b.slice().reverse(), color)
      if (i === path.length - 1) polygon(b, color)
      a = b
    }
  }
  function orb(x, y, z, rx, ry, rz, c, s = 8) {
    let previous
    const m = Math.ceil(s / 2)
    for (let i = 0; i <= m; i++) {
      const lat = Math.PI * (i / m - 0.5),
        row = []
      for (let j = 0; j < s; j++)
        row.push(
          vertex(
            x + Math.cos(lat) * Math.cos((j * tau) / s) * rx,
            y + Math.sin(lat) * ry,
            z + Math.cos(lat) * Math.sin((j * tau) / s) * rz,
          ),
        )
      if (previous)
        for (let j = 0; j < s; j++) strip([previous[j], row[j]], [previous[(j + 1) % s], row[(j + 1) % s]], c)
      previous = row
    }
  }
  // A succession of stations [x, centre y, half-height, half-beam].
  const frame = [
    [-4.3, 0.04, 0.32, 0.49],
    [-3.97, 0.055, 0.51, 0.73],
    [-3.36, 0.055, 0.67, 0.91],
    [-2.32, 0.01, 0.79, 1.04],
    [-1.28, -0.04, 0.81, 1.09],
    [-0.26, -0.09, 0.77, 1.02],
    [0.95, -0.1, 0.66, 0.85],
    [2.12, -0.07, 0.53, 0.64],
    [3.14, -0.005, 0.397, 0.426],
    [4.1, 0.1, 0.245, 0.224],
    [4.92, 0.29, 0.098, 0.081],
    [5.3, 0.43, 0.01, 0.008],
  ]
  function ring(x, seq = frame) {
    let i = 1
    while (i < seq.length - 1 && seq[i][0] < x) i++
    const a = seq[i - 1],
      b = seq[i],
      t = (x - a[0]) / (b[0] - a[0])
    return [x, mix(t, a[1], b[1]), mix(t, a[2], b[2]), mix(t, a[3], b[3])]
  }
  // A half-section ordered from ridge to keel. Independent blued and gilded strakes.
  const section = [
    [1, 0],
    [0.94, 0.39],
    [0.76, 0.7],
    [0.54, 0.9],
    [0.465, 0.938],
    [0.37, 0.915],
    [0.17, 0.965],
    [0.11, 1],
    [-0.21, 0.99],
    [-0.28, 0.97],
    [-0.49, 0.834],
    [-0.72, 0.59],
    [-0.925, 0.31],
    [-1, 0],
  ]
  function surface(x, s, i, seq = frame, offset = 0) {
    const [, y, h, w] = ring(x, seq)
    return vertex(x, y + h * section[i][0], s * (w * section[i][1] + offset))
  }
  function loft(seq, cols, indices, facets = hero) {
    for (const s of [-1, 1]) {
      for (let i = 1; i < seq.length; i++) {
        const a = seq[i - 1][0],
          b = seq[i][0]
        for (let j = 1; j < indices.length; j++) {
          const u = indices[j - 1],
            v = indices[j],
            color = cols[j - 1]
          const at = (x) => [surface(x, s, u, seq), surface(x, s, v, seq)]
          strip(at(a), at(b), color, facets ? 1 - 0.105 * (0.5 + 0.5 * Math.cos(4 * i + j * 1.1)) : 1)
        }
      }
    }
    for (const x of [seq[0][0], seq.at(-1)[0]])
      polygon(
        [
          ...indices.map((i) => surface(x, 1, i, seq)),
          ...indices
            .slice(1, -1)
            .reverse()
            .map((i) => surface(x, -1, i, seq)),
        ],
        navy,
      )
  }
  loft(
    frame,
    [shade, enamel, cream, gilt, iron, navy, gilt, enamel, brass, shade, stone, iron, brass],
    section.map((_, i) => i),
  )
  if (hero)
    for (const s of [-1, 1]) {
      for (const [j, r, c] of [
        [1, 0.022, gilt],
        [3, 0.018, sand],
        [7, 0.028, gilt],
        [9, 0.017, brass],
        [11, 0.018, brass],
      ]) {
        pipe(
          frame.map((row) => surface(row[0], s, j)),
          r,
          c,
        )
      }
      // A recessed continuous gallery of amber windows separated by pilasters.
      for (let i = 0; i < 64; i++) {
        const x = -3.96 + i * 0.117
        const window = (x, top) => {
          const [, y, h, w] = ring(x)
          return vertex(x, y + h * (top ? 0.317 : 0.207), s * (w * (top ? 0.948 : 0.974) + 0.006))
        }
        if (i % 7 !== 0)
          strip(
            [window(x, 1), window(x, 0)],
            [window(x + 0.062, 1), window(x + 0.062, 0)],
            i % 9 === 1 ? steel : sun,
            0.64 + 0.34 * Math.abs(Math.sin(i * 2)),
          )
        if (i % 4 === 0)
          pipe([surface(x, s, 3, frame, 0.003), surface(x - 0.04, s, 7, frame, 0.003)], 0.014, brass)
      }
      for (let i = 0; i < 18; i++) {
        const x = -3.79 + 0.415 * i
        pipe(
          [0, 1, 2, 3].map((j) => surface(x - j * 0.055, s, j, frame, 0.003)),
          0.009,
          iron,
        )
        pipe(
          [7, 8, 9, 10, 11, 12, 13].map((j) => surface(x + (j - 7) * 0.053, s, j, frame, 0.004)),
          0.01,
          i % 3 ? iron : brass,
        )
      }
      for (let i = 0; i < 11; i++) {
        const x = -3.25 + 0.49 * i
        for (const j of [7, 11]) {
          const a = surface(x, s, j, frame, 0.008)
          orb(a.x, a.y, a.z, 0.034, 0.034, 0.034, gilt, 5)
        }
      }
    }
  // Brass window frames on the ivory shoulder of the central hull.
  if (hero)
    for (const side of [-1, 1]) {
      const onBand = (x, k, off = 0) =>
        surface(x, side, 2)
          .lerp(surface(x, side, 3), k)
          .add(vertex(0, 0.007, side * (0.004 + off)))
      for (let i = 0; i < 16; i++) {
        const left = -3.64 + i * 0.416
        const pane = (x, k, w, tall, color, off) =>
          strip(
            [onBand(x, k, off), onBand(x, k + tall, off)],
            [onBand(x + w, k, off), onBand(x + w, k + tall, off)],
            color,
          )
        pane(left, 0.18, 0.22, 0.59, brass, 0)
        pane(left + 0.017, 0.25, 0.186, 0.44, navy, 0.006)
        for (let j = 0; j < 3; j++)
          pane(left + 0.03 + 0.057 * j, 0.34, 0.038, 0.28, (j + i) % 7 === 0 ? sun : steel, 0.011)
      }
    }
  // Twin flared wings. Each layer has a rib, a pale edge and several cut-back panels.
  function foil(s, rows, axis = 'z', palette = [brass, enamel, gilt, cream, brass]) {
    const seam = [0, 0.08, 0.56, 0.63, 0.94, 1]
    const point = ([span, a, b, y, h], t, sign) => {
      const z = y + h * sign * (1 - Math.abs(2 * t - 1) * 0.86)
      return axis === 'z' ? vertex(mix(t, a, b), z, s * span) : vertex(mix(t, a, b), span, z * s)
    }
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i]
      for (const sign of [-1, 1]) {
        for (let k = 1; k < seam.length; k++) {
          const q = (row) => [point(row, seam[k - 1], sign), point(row, seam[k], sign)]
          strip(q(a), q(b), palette[k - 1], sign === 1 ? 1 : 0.64)
        }
      }
      for (const t of [0, 1]) strip([point(a, t, 1), point(a, t, -1)], [point(b, t, 1), point(b, t, -1)], gilt)
      if (hero && i > 1 && i < rows.length - 1)
        pipe([point(a, 0, 1), point(a, 0.56, 1), point(a, 1, 1)], 0.014, brass)
    }
    if (hero) {
      for (const sign of [-1, 1]) {
        for (const t of [0.18, 0.27, 0.39, 0.69, 0.82]) {
          const row = rows.slice(0, rows.length - 1)
          for (let j = 1; j < row.length; j++) {
            const rib = (r) =>
              [point(r, t, sign), point(r, t + 0.012, sign)].map((v) =>
                v.add(axis === 'z' ? vertex(0, 0.004 * sign, 0) : vertex(0, 0, 0.004 * sign * s)),
              )
            strip(rib(row[j - 1]), rib(row[j]), brass)
          }
        }
      }
      const panels = rows.slice(1, -1)
      if (etched && axis === 'y' && rows[0][3] < 1) {
        const a = panels[0],
          b = panels[1]
        const mid = (h, k) =>
          point(a, k, 1)
            .lerp(point(b, k, 1), h)
            .add(vertex(0, 0, 0.015 * s))
        // Embossed antlers and crossed keys are visible on both sides.
        const seal = (u, v) => mid(0.23 + 0.53 * v, 0.325 + 0.14 * u + 0.146 * v)
        if (house === 'sereim') {
          for (const side of [-1, 1]) {
            const loop = Array.from({ length: 11 }, (_, j) =>
              seal(side * (0.69 + 0.26 * Math.cos((tau * j) / 10)), 0.67 + 0.26 * Math.sin((tau * j) / 10)),
            )
            pipe(loop, 0.018, sand)
            pipe([seal(0.49 * side, 0.49), seal(-0.94 * side, -0.93)], 0.019, sand)
            pipe([seal(-0.77 * side, -0.75), seal(-0.52 * side, -0.96)], 0.022, sand)
          }
        } else {
          for (const side of [-1, 1]) {
            pipe(
              [seal(0.08 * side, -0.08), seal(0.69 * side, 0.22), seal(0.99 * side, 0.63), seal(0.95 * side, 1)],
              0.018,
              sand,
            )
            pipe([seal(0.56 * side, 0.18), seal(0.49 * side, 0.61), seal(0.64 * side, 0.94)], 0.019, sand)
            pipe([seal(0.255 * side, 0.03), seal(0.17 * side, 0.53)], 0.015, sand)
          }
          polygon(
            [seal(-0.42, -0.19), seal(0.42, -0.19), seal(0.15, -0.88), seal(0, -1), seal(-0.15, -0.88)],
            sand,
          )
        }
      }
    }
    if (hero)
      for (const t of [0, 0.6, 1])
        pipe(
          rows.map((r) => point(r, t, 1)),
          0.021,
          t === 1 ? sand : gilt,
        )
  }
  for (const s of [-1, 1]) {
    foil(s, [
      [0.61, -2.84, 2.1, -0.01, 0.26],
      [1.15, -3, 1.17, 0.055, 0.2],
      [1.64, -3.3, -0.08, 0.14, 0.16],
      [2.05, -3.4, -1.03, 0.22, 0.11],
      [2.41, -3.72, -2.07, 0.27, 0.078],
      [2.73, -4.05, -3.23, 0.38, 0.042],
      [2.97, -4.27, -4.24, 0.53, 0.009],
    ])
    if (hero)
      foil(
        s,
        [
          [0.68, -3.62, -0.48, -0.22, 0.13],
          [1.41, -3.75, -1.43, -0.35, 0.098],
          [1.9, -4.06, -2.71, -0.54, 0.055],
          [2.3, -4.32, -4.3, -0.76, 0.01],
        ],
        'z',
        [brass, iron, gilt, enamel, brass],
      )
    // Swept galleries above the engine fairings.
    foil(
      s,
      [
        [0.28, -4.03, -1.52, 1.7, 0.115],
        [0.62, -4.12, -2.22, 1.82, 0.094],
        [0.99, -4.34, -3.03, 1.98, 0.061],
        [1.26, -4.57, -3.73, 2.09, 0.026],
        [1.56, -4.94, -4.89, 2.22, 0.008],
      ],
      'y',
    )
  }
  if (!hero)
    for (const side of [-1, 1]) {
      for (let k = 0; k < 23; k++) {
        const x = -3.37 + k * 0.27
        const window = (x, top) => {
          const [, y, h, w] = ring(x)
          return vertex(x, y + h * (top ? 0.326 : 0.196), side * (w * 0.96 + 0.015))
        }
        strip([window(x, 1), window(x, 0)], [window(x + 0.118, 1), window(x + 0.118, 0)], sun)
      }
    }
  // Engines are turned from a stepped profile. Hot inner lips are inset.
  function engine(x, y, z, r, bodyLength) {
    const rings = hero
      ? [
          [-0.04, 0.74, ice],
          [0.07, 0.92, gilt],
          [0.22, 0.97, navy],
          [0.3, 0.88, steel],
          [0.48, 0.91, iron],
          [0.63, 1.0, brass],
          [0.74, 1.04, gilt],
          [1.03, 0.92, navy],
          [1.12, 0.96, ice],
          [1.29, 1, iron],
          [1.47, 1.12, brass],
          [1.6, 1.14, gilt],
          [2.26, 1.09, shade],
          [2.37, 1.1, brass],
          [2.65, 1.1, enamel],
        ]
      : [
          [0, 0.77, ice],
          [0.28, 1, gilt],
          [0.99, 0.89, iron],
          [1.12, 0.94, ice],
          [1.6, 1.11, gilt],
          [2.65, 1.08, enamel],
        ]
    rings.push(
      [(bodyLength * 0.64) / r, 1.15, enamel],
      [(bodyLength * 0.7) / r, 1.11, gilt],
      [(bodyLength * 0.85) / r, 0.76, cream],
      [(bodyLength * 0.94) / r, 0.38, gilt],
      [bodyLength / r, 0.04, brass],
    )
    const sides = hero ? 14 : 7
    const at = (d, b, t) => vertex(x + d * r, y + b * r * Math.cos(t), z + b * r * Math.sin(t))
    for (let i = 1; i < rings.length; i++) {
      const ring = (j) => [at(...rings[j].slice(0, 2), angle), at(...rings[j].slice(0, 2), angle + tau / sides)]
      let angle
      for (let j = 0; j < sides; j++) {
        angle = (j * tau) / sides
        strip(ring(i - 1), ring(i), rings[i][2], i === 6 && j % 2 ? 0.6 : 1)
      }
    }
    polygon(
      Array.from({ length: sides }, (_, i) => at(-0.04, 0.74, (i * tau) / sides)),
      ice,
    )
    orb(x - 0.01, y, z, r * 0.17, r * 0.56, r * 0.56, white, hero ? 10 : 5)
    if (hero)
      for (let i = 0; i < sides; i += 2) {
        const theta = (tau * i) / sides
        pipe(
          [
            [0.23, 0.96],
            [0.73, 1.04],
            [1.57, 1.14],
            [2.9, 1.11],
          ].map(([a, b]) => at(a, b, theta)),
          r * 0.047,
          i % 4 ? brass : steel,
        )
        pipe(
          [
            at(2.9, 1.11, theta),
            at((bodyLength * 0.64) / r, 1.15, theta),
            at((bodyLength * 0.85) / r, 0.76, theta),
          ],
          r * 0.038,
          brass,
        )
      }
    glows.push([x, y, z, r])
  }
  const glows = []
  engine(-4.65, 0.0, 0, 0.49, 3.8)
  for (const s of [-1, 1]) engine(-4.45, 0, s * 1.7, 0.324, 4.49)
  // Receding upper-deck salons and the bow's high-cut crest.
  function palace(x, y, length, h, w, c) {
    const profile = [
      [0, 0, 0.62, 0.62],
      [0.1, 0.045, 0.94, 0.88],
      [0.28, 0, 1, 1],
      [0.64, 0, 0.93, 0.86],
      [0.94, 0, 0.56, 0.44],
      [1, 0, 0.1, 0.13],
    ].map(([u, j, k, l]) => [x + u * length, y + j * h, h * k, w * l])
    if (x > -1.1) for (const pt of profile) pt[1] += 0.04 - 0.28 * ((pt[0] - x) / length) ** 2
    loft(profile, [c, cream, gilt, navy, brass, iron], [0, 2, 3, 5, 8, 10, 13])
    if (hero)
      for (const s of [-1, 1]) {
        for (let i = 1; i < length / 0.108; i++) {
          const q = x + i * 0.108
          const pane = (pos, f) => {
            const [, cy, cyh, cz] = ring(pos, profile)
            return vertex(pos, cy + f * cyh, s * (cz * (0.962 - 0.095 * f) + 0.018))
          }
          strip(
            [pane(q, 0.25), pane(q, -0.08)],
            [pane(q + 0.06, 0.25), pane(q + 0.06, -0.08)],
            i % 8 === 0 ? steel : sun,
          )
        }
        for (const j of [2, 5, 8])
          pipe(
            profile.map((v) => surface(v[0], s, j, profile)),
            0.018,
            gilt,
          )
      }
    return profile
  }
  palace(-4.03, 0.52, 3.86, 0.283, 0.72, enamel)
  if (hero) palace(-3.59, 0.845, 2.77, 0.237, 0.555, shade)
  palace(-3.2, hero ? 1.1 : 0.82, 1.8, 0.22, 0.415, enamel)
  const fore = palace(-1.04, 0.58, 3.92, 0.205, 0.41, cream)
  if (hero) {
    const deck = (x, z, above = 0) => {
      const [, y, h, w] = ring(x, fore)
      return vertex(x, y + h * (1 - Math.abs(z / w) * 0.34) + 0.009 + above, z)
    }
    const xs = [-0.88, -0.65, -0.34, 0.1, 0.37, 0.64, 1.02, 1.46, 1.95, 2.4, 2.61]
    const widths = [0.063, 0.15, 0.198, 0.215, 0.219, 0.206, 0.18, 0.15, 0.114, 0.065, 0.008]
    for (const s of [-1, 1]) {
      const rim = xs.map((x, i) => deck(x, s * widths[i]))
      for (let j = 1; j < xs.length; j++) {
        const row = (k) => [deck(xs[k], 0), rim[k]]
        strip(row(j - 1), row(j), j === 3 || j === 6 ? enamel : shade)
      }
      pipe(rim, 0.018, gilt)
      for (let i = 1; i < xs.length - 1; i++) {
        pipe([deck(xs[i], s * widths[i]), deck(xs[i], s * widths[i] * 1.3, 0)], 0.017, brass)
      }
    }
    const cx = 0.36
    for (let j = 0; j < 8; j++) {
      const t = (tau * j) / 8
      const point = (a, r) => deck(cx + Math.cos(a) * r * 1.6, Math.sin(a) * r, 0.02)
      polygon(
        [point(t, 0), point(t - 0.49, 0.067), point(t, j % 2 ? 0.123 : 0.194), point(t + 0.49, 0.067)],
        sand,
      )
    }
    for (const j of [-1, 1]) {
      const line = (x, z) => deck(x, z * j, 0.023)
      pipe([line(0.61, 0.025), line(1.48, 0.073), line(2.42, 0.022)], 0.012, gilt)
      pipe([line(0.06, 0.023), line(-0.38, 0.092), line(-0.83, 0.012)], 0.013, gilt)
    }
    orb(0.36, 0.837, 0, 0.105, 0.094, 0.093, brass, 8)
    orb(0.36, 0.875, 0, 0.06, 0.073, 0.06, ice, 8)
    for (let j = 0; j < 4; j++) {
      const q = frame[j + 2]
      for (const s of [-1, 1]) {
        const p = surface(q[0], s, 2)
        orb(p.x, p.y + 0.045, p.z, 0.12, 0.058, 0.094, brass, 6)
        orb(p.x, p.y + 0.081, p.z, 0.076, 0.042, 0.063, sun, 6)
      }
    }
  }
  for (const s of [-1, 1]) {
    pipe(
      [
        vertex(0.52, 0.674, s * 0.26),
        vertex(1.3, 0.63, s * 0.32),
        vertex(2.72, 0.41, s * 0.23),
        vertex(4.14, 0.36, s * 0.07),
        vertex(5.26, 0.438, 0),
      ],
      0.034,
      gilt,
    )
    if (hero) {
      pipe(
        [
          vertex(-3.75, -0.24, s * 0.56),
          vertex(-2.31, -0.68, s * 0.57),
          vertex(0.68, -0.68, s * 0.47),
          vertex(3.2, -0.26, s * 0.24),
          vertex(4.44, 0.08, s * 0.081),
        ],
        0.04,
        brass,
      )
      for (let j = 0; j < 3; j++) {
        const point = (x) => surface(x, s, 7, frame, 0.028)
        const a = point(1.75 + j * 0.47)
        pipe(
          [
            a.clone().add(vertex(-0.25, 0.04, 0)),
            a.clone().add(vertex(-0.08, -0.075, 0.03 * s)),
            a.clone().add(vertex(0.05, 0.06, 0)),
          ],
          0.023,
          gilt,
        )
      }
    }
  }
  if (hero) {
    // Suspended astrolabe and split crown, visible over the bridge.
    const cx = -2.52,
      cy = 1.79
    for (const [r, tilt] of [
      [0.643, 0],
      [0.53, 0.59],
      [0.46, -0.53],
    ]) {
      const line = Array.from({ length: 41 }, (_, j) => {
        const a = (tau * j) / 40
        return vertex(
          cx + Math.cos(a) * r * Math.cos(tilt),
          cy + Math.sin(a) * r,
          Math.cos(a) * r * Math.sin(tilt),
        )
      })
      pipe(line, 0.028, gilt)
    }
    orb(cx, cy, 0, 0.172, 0.172, 0.172, ice, 12)
    orb(cx, cy, 0, 0.084, 0.084, 0.196, white, 8)
    for (let i = 0; i < 8; i++) {
      const t = (i * tau) / 8
      orb(cx + 0.643 * Math.cos(t), cy + 0.643 * Math.sin(t), 0, 0.049, 0.049, 0.05, sand, 6)
    }
    pipe([vertex(cx, 1.18, 0), vertex(cx, 2.62, 0)], 0.026, brass)
    for (const s of [-1, 1]) {
      pipe(
        [vertex(-3.33, 1.02, s * 0.235), vertex(-2.76, 1.59, s * 0.2), vertex(-2.59, 1.76, s * 0.11)],
        0.046,
        gilt,
      )
      foil(
        s,
        [
          [0.33, -3.85, -0.75, 0.56, 0.11],
          [0.96, -4.03, -2.09, 0.59, 0.09],
          [1.44, -4.28, -3.05, 0.65, 0.057],
          [1.95, -4.55, -4.1, 0.67, 0.023],
          [2.19, -4.81, -4.77, 0.68, 0.007],
        ],
        'y',
        [brass, enamelLight, sand, cream, gilt],
      )
    }
  }
  for (const { positions, colors, material } of sets) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.computeVertexNormals()
    const mesh = new T.Mesh(g, material)
    ship.add(mesh)
  }
  const glow = new T.ShaderMaterial({
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `varying vec3 n; varying vec3 v;
      void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;}`,
    fragmentShader: `varying vec3 n; varying vec3 v;
      void main(){float a=pow(max(0.,dot(normalize(n),normalize(v))),3.);
        gl_FragColor=vec4(.19,.62,1.,.51*a);}`,
  })
  const sphere = new T.SphereGeometry(1, hero ? 16 : 8, hero ? 10 : 6)
  for (const [x, y, z, r] of glows) {
    const halo = new T.Mesh(sphere, glow)
    halo.position.set(x - r * 0.36, y, z)
    halo.scale.set(r * 1.63, r * 1.2, r * 1.2)
    ship.add(halo)
  }
  if (hero) {
    const lens = new T.Mesh(sphere, glow)
    lens.position.set(-2.52, 1.79, 0)
    lens.scale.setScalar(0.54)
    ship.add(lens)
  }
  return ship
}
