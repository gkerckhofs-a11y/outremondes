/* Outreciel. Projection orthographique sur la sphère, reliefs et climats procéduraux de l’Observatoire. */

const src = ['relief', 'ombrage', 'humidite', 'nuages']
const D = 2048,
  S = 2047,
  K = 1024,
  TURN = D / (2 * Math.PI),
  cache = new Map(),
  palettes = new Map(),
  sprites = new Map()
let textures
const smallCanvas = (w, h = w) => {
  const a = document.createElement('canvas')
  a.width = w
  a.height = h
  return a
}
const clamp = (t) => Math.max(0, Math.min(1, t))
const color = (h) => [
  parseInt(h.substr(0, 2), 16),
  parseInt(h.substr(2, 2), 16),
  parseInt(h.substr(4, 2), 16),
]
const biomeMap = {
  red: [0, 0.3, 'ee8546', '311118 63312c 923826 c45831 ed9962 e8c495 ffd8ad'],
  amber: [24, 0.43, 'ffab62', '5a3830 8f4e2c b47845 f1bb74 d59851 e3c490 f8f0db'],
  salt: [50, 0.36, 'b3defe', '212b3c 412924 bb7c52 d4aa7f ded2c6 cfa582 f9f7f1'],
  fire: [48, 0.44, 'e54f28', '902418 e33516 362529 37232a 5f4841 8f726b d4a78b'],
  ocean: [146, 1, '4ebcff', '061934 0f365c 16506b 247889 7cbfa9 717c4a a89b73'],
  lake: [134, 0.97, '69e0ea', '041b35 0b3f58 12606f 428e97 afb88f 386e68 988b61'],
  delta: [120, 0.88, '6ee6ff', '031c34 0b3e62 0f6167 23a29d 82ddc4 adb777 418b58'],
  crop: [97, 0.7, 'a3daff', '062536 143d53 1e5b72 5592a2 e1ca87 c79647 77844c'],
  forest: [94, 0.87, '57d1d2', '051730 0a2b47 19485c 338288 aabe89 386748 1a573d'],
  snow: [85, 0.77, '81d9ff', '071934 103552 24516d 44758e 75a8bd b3cad4 e0e7e9'],
  high: [83, 0.66, '67b6e4', '091a2a 103755 1a4964 597e94 9fa69b 555957 b69e81'],
  royal: [100, 0.79, 'a7b5ff', '13162e 232956 343b6f 5d77a7 c9bf9f b99c6f 655671'],
}
function characteristics(b) {
  const id = String(b.id || b.name || 'x'),
    name = (b.biome || '').toLowerCase()
  let seed = 2166136261
  for (let i = 0; i < id.length; i++) seed = Math.imul(seed ^ id.charCodeAt(i), 16777619) >>> 0
  let style =
    {
      ronce: 'red',
      meros: 'crop',
      selas: 'ocean',
      ilyne: 'forest',
      'acc-aulneve': 'delta',
      dravenn: 'fire',
      astrea: 'royal',
      solance: 'royal',
      halys: 'amber',
      kareth: 'salt',
      neris: 'ocean',
      veyr: 'high',
      orvane: 'lake',
      velune: 'ocean',
      teras: 'red',
    }[id] ||
    (/volcan|forges/.test(name)
      ? 'fire'
      : /canyon/.test(name)
        ? 'red'
        : /aride|filons/.test(name)
          ? 'amber'
          : /delta|marais/.test(name)
            ? 'delta'
            : /lac|littoral|sources/.test(name)
              ? 'lake'
              : /polaire|glace|froid/.test(name)
                ? 'snow'
                : /forêt|jardin/.test(name)
                  ? 'forest'
                  : /montagne|plateau/.test(name)
                    ? 'high'
                    : /plaine|prairie/.test(name)
                      ? 'crop'
                      : /vallée/.test(name)
                        ? 'forest'
                        : ['royal', 'lake', 'high', 'amber', 'salt', 'forest'][seed % 6])
  const [sea, clouds, air, colors] = biomeMap[style]
  const offset = { ronce: 1237, 'acc-aulneve': 1700, meros: 532 }[id] ?? seed & S
  const terrain = new Int32Array(K)
  const exceptional = ['ronce', 'acc-aulneve', 'meros'].includes(id)
  const phase = ((seed >>> 11) & 255) * 0.02454
  const bend = ((seed >>> 22) & 127) - 64
  for (let v = 0; v < K; v++) {
    const vy = v / K
    const by = exceptional ? v : v + Math.round(Math.sin(Math.PI * vy) * Math.sin(phase * 0.5 + vy * 9) * 30)
    const shift = exceptional
      ? offset
      : offset + Math.round(Math.sin(phase + vy * 12) * bend + Math.cos(phase * 0.75 + vy * 5) * 45)
    terrain[v] = ((!exceptional && seed & 256 ? 1023 - by : by) << 11) | (shift & S)
  }
  return {
    id,
    style,
    seed,
    terrain,
    base: offset,
    storm: (seed >>> 12) & S,
    sea: sea ? sea + ((seed >>> 24) % 25) - 12 : 0,
    clouds,
    air: color(air),
    colors,
  }
}
function table(o) {
  let key = o.id,
    lut = palettes.get(key)
  if (lut) return lut
  lut = new Uint8ClampedArray(256 * 64 * 4)
  const cols = o.colors.split(' ').map(color),
    water = o.sea > 70
  const dry = o.style === 'red' || o.style === 'amber' || o.style === 'salt',
    melt = o.style === 'fire'
  const snow = o.style === 'snow',
    high = o.style === 'high'
  const levels = water
    ? [0, o.sea - 48, o.sea - 20, o.sea - 6, o.sea, o.sea + 5, o.sea + 44]
    : melt
      ? [0, 12, 24, 71, 134, 190, 255]
      : [0, 40, 85, 124, 165, 208, 255]
  let p = 0
  for (let h = 0; h < 256; h++) {
    while (p < 5 && h > levels[p + 1]) p++
    const t = clamp((h - levels[p]) / (levels[p + 1] - levels[p])),
      k = h * 256
    const rock = clamp((h - o.sea - 24) / 60) * (snow ? 0.04 : 0.7),
      coast = water && h > o.sea + 1
    const R = cols[p][0] + (cols[p + 1][0] - cols[p][0]) * t,
      G = cols[p][1] + (cols[p + 1][1] - cols[p][1]) * t,
      B = cols[p][2] + (cols[p + 1][2] - cols[p][2]) * t
    for (let m = 0; m < 64; m++) {
      const j = k + m * 4,
        f = (m - 30) / 30
      let r = R,
        g = G,
        b = B
      if (coast) {
        const frost = clamp((h - (snow ? 124 : high ? 176 : 212) + f * 20) / 34)
        r += f * 39
        g += f * 22
        b += f * 6
        r += (156 - r) * rock
        g += (135 - g) * rock
        b += (118 - b) * rock
        r += (227 - r) * frost
        g += (237 - g) * frost
        b += (240 - b) * frost
      } else if (dry || melt) {
        r += f * 43
        g += f * 36
        b += f * 29
      }
      lut[j] = r
      lut[j + 1] = g
      lut[j + 2] = b
      lut[j + 3] = water && h < o.sea ? 1 : 0
    }
  }
  if (palettes.size > 32) palettes.delete(palettes.keys().next().value)
  palettes.set(key, lut)
  return lut
}
function geometry(n) {
  if (cache.has(n)) return cache.get(n)
  const len = n * n,
    uv = new Uint32Array(len),
    light = new Float32Array(len),
    haze = new Float32Array(len),
    spec = new Float32Array(len),
    ice = new Float32Array(len),
    alpha = new Uint8Array(len)
  const t = -0.285,
    ct = Math.cos(t),
    st = Math.sin(t)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = x + y * n,
        xx = ((x + 0.5) * 2) / n - 1,
        yy = ((y + 0.5) * 2) / n - 1,
        r = xx * xx + yy * yy
      if (r >= 1) continue
      const z = Math.sqrt(1 - r),
        ex = xx * ct - yy * st,
        ey = xx * st + yy * ct
      const u = Math.floor(K + TURN * Math.atan2(ex, z)),
        v = Math.floor(K / 2 + TURN * Math.asin(ey))
      const lam = -0.732 * xx - 0.465 * yy + 0.5 * z
      const sun = Math.max(0, lam),
        dawn = clamp((lam + 0.16) * 3.125)
      uv[i] = (v << 11) + u
      alpha[i] = Math.round(255 * clamp((1 - r) * n * 0.32))
      light[i] = 0.024 + Math.sqrt(sun) * 0.78 + 0.22 * dawn
      haze[i] =
        (0.022 + 0.145 * Math.pow(1 - z, 1.3) + 0.86 * Math.pow(1 - z, 6)) *
        (0.16 + 0.84 * clamp((lam + 0.22) * 1.5))
      spec[i] = Math.pow(Math.max(0, -0.4226 * xx - 0.26847 * yy + 0.866 * z), 65) * 138
      ice[i] = Math.abs(ey)
    }
  const mesh = { uv, alpha, light, haze, spec, ice }
  cache.set(n, mesh)
  return mesh
}
function bake(o, n, turn, rec) {
  const mesh = geometry(n),
    { uv, light, haze, spec, ice, alpha } = mesh
  if (!rec) {
    const c = smallCanvas(n),
      p = c.getContext('2d'),
      im = p.createImageData(n, n)
    rec = { c, p, im }
  }
  const out = rec.im.data,
    lut = table(o),
    at = o.air,
    [height, relief, wet, cloud] = textures
  const rowMap = o.terrain,
    shift = turn & S,
    sky = (o.storm + turn) & S,
    wetOffset = (o.storm * 3) & S
  const cloudLat = o.seed & 8 ? 2095104 : 0,
    cloudLon = o.seed & 16 ? 2047 : 0
  const lava = o.style === 'fire',
    icy = o.style === 'snow',
    dry = o.style === 'red' || o.style === 'amber',
    weather = o.clouds
  for (let i = 0; i < uv.length; i++) {
    const a = alpha[i]
    if (!a) continue
    const ll = uv[i],
      base = ll & ~S,
      row = rowMap[ll >>> 11],
      k = (row & ~S) | ((ll + row + shift) & S),
      h = height[k],
      m = wet[base | ((ll + shift + wetOffset + o.base) & S)] >> 2,
      j = (h * 64 + m) * 4
    const l = light[i],
      z = haze[i],
      s = spec[i],
      sea = lut[j + 3]
    const cl = cloud[(base ^ cloudLat) | (((ll + sky) & S) ^ cloudLon)] * (weather / 255)
    const frost = icy
      ? clamp((ice[i] - 0.63) * 4.5 + (m - 28) * 0.016)
      : dry || lava
        ? 0
        : clamp((ice[i] - 0.94) * 12 + (m - 30) * 0.016)
    const cover = frost + cl * (1 - frost)
    const terrain = sea ? 1 : Math.max(0.35, 1 + (relief[k] - 128) * 0.0145)
    const lum = l * terrain * (1 - cover)
    const highlight = s * (sea * 0.72 + 0.035) * (1 - cover)
    const fires = lava && h < 24 ? (25 - h) * 7.4 : 0
    const shade = cover * l * 237 + highlight
    const p = i * 4
    out[p] = lut[j] * lum + shade + z * at[0] + fires + 2
    out[p + 1] = lut[j + 1] * lum + shade * 0.997 + z * at[1] + fires * 0.18 + 6
    out[p + 2] = lut[j + 2] * lum + shade * 0.997 + z * at[2] + 10
    out[p + 3] = a
  }
  rec.p.putImageData(rec.im, 0, 0)
  rec.turn = turn
  return rec
}
const worldCache = new Map()
function drawGlobe(ctx, body, cx, cy, radius, rotation = 0, detail = false) {
  if (!(radius > 0)) return
  let o = worldCache.get(body.id || body.name)
  if (!o) {
    o = characteristics(body)
    worldCache.set(body.id || body.name, o)
  }
  const r = radius,
    a = o.air.join(','),
    s = detail && r > 62 ? 2 : r > 32 ? 1 : 0
  const n = s === 2 ? (innerWidth < 600 ? 480 : 656) : s === 1 ? 184 : 80
  const turn = s === 2 ? Math.round(TURN * rotation) & S : 0
  let key = o.id + ':' + n
  let info = sprites.get(key)
  if (textures && (!info || info.turn !== turn)) {
    info = bake(o, n, turn, info)
    if (!sprites.has(key)) {
      const max = s === 2 ? 2 : s === 1 ? 10 : 48
      const entries = [...sprites.keys()].filter((k) => k.endsWith(':' + n))
      if (entries.length >= max) sprites.delete(entries[0])
      sprites.set(key, info)
    }
  }
  ctx.save()
  const glow = ctx.createRadialGradient(cx, cy, r * 0.97, cx, cy, r * 1.13)
  glow.addColorStop(0, 'rgba(' + a + ',.47)')
  glow.addColorStop(0.24, 'rgba(' + a + ',.17)')
  glow.addColorStop(0.55, 'rgba(' + a + ',.045)')
  glow.addColorStop(1, 'rgba(' + a + ',0)')
  ctx.fillStyle = glow
  ctx.fillRect(cx - r * 1.14, cy - r * 1.14, r * 2.28, r * 2.28)
  if (info) {
    ctx.drawImage(info.c, cx - r, cy - r, 2 * r, 2 * r)
  } else {
    const fallback = ctx.createRadialGradient(
      cx - r * 0.52,
      cy - r * 0.53,
      0,
      cx - r * 0.52,
      cy - r * 0.53,
      r * 1.58,
    )
    fallback.addColorStop(0, 'rgb(' + a + ')')
    fallback.addColorStop(0.8, '#050a16')
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fillStyle = fallback
    ctx.fill()
  }
  const line = ctx.createLinearGradient(cx - r * 0.77, cy - r * 0.64, cx + r * 0.77, cy + r * 0.64)
  line.addColorStop(0, '#fffdf3')
  line.addColorStop(0.32, 'rgba(' + a + ',.64)')
  line.addColorStop(0.76, 'rgba(' + a + ',.024)')
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.lineWidth = Math.max(0.65, r * 0.005)
  ctx.strokeStyle = line
  ctx.stroke()
  ctx.restore()
}
drawGlobe.ready = Promise.all(
  src.map(
    (url) =>
      new Promise((resolve, reject) => {
        const img = new Image()
        img.onload = () => {
          const temp = smallCanvas(D, K),
            c = temp.getContext('2d', { willReadFrequently: true })
          c.drawImage(img, 0, 0)
          const v = c.getImageData(0, 0, D, K).data,
            p = new Uint8Array(D * K)
          for (let i = 0; i < p.length; i++) p[i] = v[4 * i]
          temp.width = 1
          resolve(p)
        }
        img.onerror = reject
        img.src = '/art/observatoire/' + url + '.webp'
      }),
  ),
)
  .then((t) => {
    textures = t
    src.length = 0
    geometry(80)
    geometry(innerWidth < 600 ? 480 : 656)
    return true
  })
  .catch(() => false)
export { drawGlobe }
