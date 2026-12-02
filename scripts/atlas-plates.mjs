// Offline illustrated plates. Private pack is served by an authorization-checked route.
import sharp from 'sharp'
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const root = 'data/atlas/'
const { systems, planets } = JSON.parse(await readFile('data/catalogue.json', 'utf8'))
const welcome = JSON.parse(await readFile('data/mondes-accueil.json', 'utf8'))
const historicalBiomes = [
  'Plaine',
  'Forêt',
  'Aride',
  'Littoral',
  'Plateau',
  'Volcanique',
  'Polaire',
  'Vallée',
  'Aride',
  'Lac',
  'Plateau',
  'Polaire',
  'Forêt',
  'Vallée',
  'Montagne',
  'Canyon',
  'Littoral',
  'Littoral',
  'Prairie',
  'Plateau',
  'Plaine',
  'Prairie',
  'Vallée',
  'Forêt',
  'Polaire',
]
const tones = {
  Delta: ['174659', 'a39f60', 0.52],
  Littoral: ['163d55', 'a4a071', 0.6],
  Lac: ['224458', 'bbb18c', 0.48],
  Marais: ['1f4140', '83944d', 0.5],
  Forêt: ['143d44', '5a8146', 0.4],
  Prairie: ['1c5156', 'a79c51', 0.36],
  Plaine: ['315666', 'b29b5d', 0.32],
  Plateau: ['4d525c', 'ae875f', 0.28],
  Montagne: ['2d424d', '9f9b89', 0.2],
  Canyon: ['4c303b', 'c4834e', 0.24],
  Aride: ['6b4d43', 'd3a565', 0.12],
  Polaire: ['324b65', 'becfd2', 0.43],
  Volcanique: ['292e39', '925645', 0.23],
  Vallée: ['264857', '879653', 0.37],
}
const rgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
const mix = (a, b, t) => a + (b - a) * t
const clamp = (v) => Math.max(0, Math.min(1, v))
function texture(seed) {
  const grid = new Float32Array(64 ** 3)
  for (let i = 0; i < grid.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    grid[i] = seed / 4294967296
  }
  return function noise(x, y, z) {
    const X = Math.floor(x),
      Y = Math.floor(y),
      Z = Math.floor(z)
    let a = x - X,
      b = y - Y,
      c = z - Z
    a = a * a * (3 - 2 * a)
    b = b * b * (3 - 2 * b)
    c = c * c * (3 - 2 * c)
    const at = (i, j, k) => grid[((X + i) & 63) + 64 * (((Y + j) & 63) + 64 * ((Z + k) & 63))]
    return mix(
      mix(mix(at(0, 0, 0), at(1, 0, 0), a), mix(at(0, 1, 0), at(1, 1, 0), a), b),
      mix(mix(at(0, 0, 1), at(1, 0, 1), a), mix(at(0, 1, 1), at(1, 1, 1), a), b),
      c,
    )
  }
}
const width = 720,
  height = 390
const back = await sharp('public/art/atlas-ciel.webp')
  .resize(width, height)
  .removeAlpha()
  .raw()
  .toBuffer()
const bundles = new Map(systems.map((s) => [s.id, { plates: [], bytes: 0 }]))
const index = {}
for (const p of [
  ...systems.map((s) => ({ ...s, star: true })),
  ...planets.map((p, i) => ({ ...p, biome: historicalBiomes[i] })),
  ...welcome,
]) {
  const key = (p.star ? 's/' : 'p/') + p.id,
    digest = createHash('sha256').update(key).digest(),
    noise = texture(digest.readUInt32LE(0))
  const [o, l, coast] = tones[p.biome] || tones.Plaine,
    sea = rgb(o),
    land = rgb(l)
  const radius = 136 + (digest[4] % 24),
    cx = 370 + (digest[5] - 128) * 0.72,
    cy = 193 + (digest[6] - 128) * 0.12
  const raw = Buffer.from(back),
    fq = 2.3 + digest[7] / 120,
    angle = digest[8] / 80,
    tilt = 0.12 + (digest[9] / 255) * 0.45
  const warm = p.star
    ? [170 + (digest[11] % 85), 122 + (digest[12] % 81), 92 + (digest[13] % 100)]
    : [117, 157, 183]
  for (
    let y = Math.max(0, Math.floor(cy - radius * 1.52));
    y < Math.min(height, cy + radius * 1.52);
    y++
  )
    for (
      let x = Math.max(0, Math.floor(cx - radius * 1.52));
      x < Math.min(width, cx + radius * 1.52);
      x++
    ) {
      const u = (x - cx) / radius,
        v = (cy - y) / radius,
        rr = u * u + v * v,
        idx = (y * width + x) * 3
      if (rr > 1) {
        const gl = Math.exp(-(Math.sqrt(rr) - 1) * (p.star ? 10 : 48)) * (p.star ? 0.78 : 0.29)
        for (let c = 0; c < 3; c++) raw[idx + c] = Math.min(255, raw[idx + c] + warm[c] * gl)
        continue
      }
      const z = Math.sqrt(1 - rr),
        nx = u * Math.cos(angle) + z * Math.sin(angle),
        nz = z * Math.cos(angle) - u * Math.sin(angle)
      const phase = 36 + digest[15] / 24
      let e = 0,
        am = 0.53,
        f = fq
      for (let j = 0; j < 6; j++) {
        e += am * noise(phase + f * nx, 12 + f * v, 7 + f * nz)
        f *= 2.02
        am *= 0.5
      }
      const fine = noise(34 + nx * 55, 22 + v * 55, nz * 55),
        light = clamp(-u * 0.76 + v * tilt + z * 0.7)
      if (p.star) {
        const mott = clamp((e - 0.2) * 1.6 + 0.15 * fine),
          ring = 0.35 + 0.65 * Math.pow(z, 0.48)
        for (let c = 0; c < 3; c++)
          raw[idx + c] = Math.min(
            255,
            (warm[c] + mott * (c === 2 ? 65 : 95)) * ring * (0.71 + mott * 0.37),
          )
        continue
      }
      const cut = 0.27 + coast * 0.42,
        continent = clamp((e - cut) * 52),
        upland = clamp((e - cut) * 3.2)
      const cloud =
        clamp(
          (noise(32 + nx * 4 + v * 2, 9 + v * 7, nz * 5 + e * 5) * 0.57 +
            noise(nx * 17 + 3, v * 22 + 5, nz * 16) * 0.28 +
            fine * 0.15 -
            0.58) *
            3.8,
        ) * 0.7
      const frost = clamp(
        (Math.abs(v) +
          e * 0.32 -
          (p.biome === 'Polaire' ? 0.5 : p.biome === 'Aride' ? 1.18 : 0.97)) *
          3.8,
      )
      for (let c = 0; c < 3; c++) {
        let t = mix(
          sea[c] * (0.76 + e * 0.49),
          land[c] * (0.66 + upland * 0.65 + fine * 0.2),
          continent,
        )
        t = mix(t, [221, 223, 210][c], Math.max(cloud, frost))
        raw[idx + c] = Math.min(
          255,
          t * (0.075 + 0.98 * Math.pow(light, 0.63)) +
            warm[c] * Math.pow(1 - z, 3) * 0.51 * (0.25 + 0.75 * light),
        )
      }
    }
  const buf = await sharp(raw, { raw: { width, height, channels: 3 } })
    .webp({ quality: 77 })
    .toBuffer()
  const systemId = p.star ? p.id : systems.find((s) => s.name === p.system).id,
    bundle = bundles.get(systemId)
  index[key] = [systemId, bundle.bytes, buf.length]
  bundle.plates.push(buf)
  bundle.bytes += buf.length
}
for (const [id, bundle] of bundles)
  await writeFile(root + id + '.pack', Buffer.concat(bundle.plates))
await writeFile(root + 'index.json', JSON.stringify(index, null, 2) + '\n')
console.log(
  Object.keys(index).length +
    ' planches spécifiques · ' +
    [...bundles.values()].reduce((s, b) => s + b.bytes, 0) +
    ' octets',
)
