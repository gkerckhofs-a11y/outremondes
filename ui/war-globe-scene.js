import * as T from 'three'
import { chartSeed } from '../lib/territory-geometry'
import { V, orbitalDial, line, ring, halo, planet, clamp, ease } from './ronce/cosmos'
import { makeShip } from './ronce/ships'
import { makeLegion } from './ronce/legions'

const palettes = [
  [
    [0.024, 0.055, 0.14],
    [0.055, 0.33, 0.52],
    [0.56, 0.91, 0.94],
  ],
  [
    [0.024, 0.07, 0.092],
    [0.07, 0.42, 0.4],
    [0.74, 0.94, 0.75],
  ],
  [
    [0.09, 0.035, 0.15],
    [0.39, 0.24, 0.55],
    [0.95, 0.78, 0.85],
  ],
  [
    [0.04, 0.04, 0.16],
    [0.27, 0.33, 0.69],
    [0.84, 0.85, 1],
  ],
  [
    [0.1, 0.055, 0.07],
    [0.72, 0.45, 0.16],
    [1, 0.87, 0.68],
  ],
]
const neutral = { zoom: 1, dx: 0, dy: 0, turn: 0, lean: 0 }
const up = 1.09
export function prepareGlobe(canvas, fail) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
  renderer.outputColorSpace = T.SRGBColorSpace
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 9000)
  const table = new T.Group()
  scene.add(table, new T.HemisphereLight(0xffefd9, 0x405e8c, 1.8))
  const key = new T.DirectionalLight(0xffe6c6, 2.1)
  key.position.set(-5, 9, 3)
  scene.add(key)
  const loader = new T.TextureLoader(),
    textures = new Map()
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  let closed = false,
    visible = true,
    dirty = true,
    frame,
    previous = 0,
    time = 0,
    data,
    chosen,
    markers = [],
    paths = [],
    dial,
    preview
  let width = 0,
    height = 0,
    compact = false
  const cameraState = { ...neutral },
    target = { ...neutral }
  let source,
    started = 0,
    placeLabels = true
  function texture(path, crest = false) {
    if (!path) return
    if (!textures.has(path)) {
      const value = loader.load(
        path,
        () => {
          dirty = true
        },
        undefined,
        () => {
          if (!closed && !crest) fail()
        },
      )
      if (crest) value.colorSpace = T.SRGBColorSpace
      else value.wrapS = value.wrapT = T.RepeatWrapping
      textures.set(path, value)
    }
    return textures.get(path)
  }
  const maps = Object.fromEntries(
    ['relief', 'ombrage', 'humidite', 'nuages'].map((k) => [k, texture('/art/observatoire/' + k + '.webp')]),
  )
  function release(group) {
    const resources = new Set()
    group.traverse((o) => {
      if (o.geometry && !o.isSprite) resources.add(o.geometry)
      if (o.material) for (const m of [o.material].flat()) resources.add(m)
    })
    for (const resource of resources) resource.dispose()
    group.clear()
  }
  function resize() {
    width = canvas.clientWidth
    height = canvas.clientHeight
    if (!width || !height) return
    compact = width < 570
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75, Math.sqrt(1760000 / (width * height))))
    renderer.setSize(width, height, false)
    Object.assign(camera, { left: -width / 2, right: width / 2, top: height / 2, bottom: -height / 2 })
    if (data) populate()
  }
  function populate() {
    release(table)
    markers = []
    paths = []
    const local = !!data.region
    const crowded = local && data.markers.length > 12
    const radius = local
      ? clamp(Math.min(width, height) * (crowded ? 0.037 : 0.059), 10, crowded ? 21 : 36)
      : clamp(Math.min(width, height) * 0.046, 13, 28)
    const spanX = width - (compact ? 20 : 8),
      spanY = height - (compact ? 68 : 46)
    const place = (x, y) => V((x - 0.5) * spanX, 0, (y - 0.5) * spanY * up - 7)
    dial = orbitalDial(table, Math.min(width * 0.47, height * 0.57), -7, 0.58)
    dial.scale.z = up
    if (!local) {
      const p = halo(table, place(0.28, 0.225), 270, 0xffbf78, 0.72)
      halo(p, V(), 1.42, 0xffdca2, 0.69, 0.012)
    }
    for (const item of data.markers) {
      const group = new T.Group()
      const origin = place(item.x, item.y)
      group.position.copy(origin)
      table.add(group)
      const seed = chartSeed(item.key)
      const tint = item.disputed || item.blockaded ? 0xff936a : item.tint
      const node = { item, origin, group, seed, anchor: null }
      markers.push(node)
      if (item.orbit) {
        const r = item.unit ? (compact ? 13 : 19) : 7
        ring(group, r, 0, 0xffd694, 0.86)
        ring(group, r + 3, 0, 0xddb675, 0.38)
        if (item.unit) {
          const ship = makeShip(item.unit.houseId, false)
          group.add(ship)
          ship.scale.setScalar(compact ? 4.1 : 6.25)
          ship.rotation.set(-0.22, 0.31, 0.05)
          halo(ship, V(-4.4, 0, 0), 4.4, 0x6ad6ff, 1.1)
          node.model = ship
        }
        continue
      }
      const r = radius * (local ? 1 : 1 + ((seed % 7) - 3) * 0.045)
      const shade = item.anonymous ? 0x7488a3 : tint
      halo(group, V(), r * 7.9, shade, 0.68)
      const orbit = ring(group, r * 1.35, 0, shade, 0.86)
      orbit.rotation.set(0.41, 0, -0.17)
      if (item.anonymous) {
        group.add(
          new T.Mesh(
            new T.SphereGeometry(r * 0.68, 16, 10),
            new T.MeshBasicMaterial({ wireframe: true, color: 0x7888a0, transparent: true, opacity: 0.27 }),
          ),
        )
      } else {
        const body = planet(maps, item.world === 'ronce' ? undefined : palettes[seed % palettes.length])
        body.mesh.scale.setScalar(r)
        body.mesh.rotation.set(-1.09, 0, (seed % 19) * 0.2)
        group.add(body.mesh)
        node.body = body
        if (!local) {
          const band = ring(group, 1.67 * r, 0, 0xecc984, 0.55)
          band.rotation.set(0.36, 0, -0.17)
          const light = halo(group, V(), 0.98 * r, 0xffdfa0, 1.45)
          node.light = light
        }
      }
      node.accent = ring(group, r * 1.53, 0, 0xffdc83, 1)
      if (item.blockaded || item.disputed) ring(group, r * 1.74, 0, 0xff7954, 0.91)
      if (item.unit) {
        const troop = makeLegion(item.unit.houseId, texture(item.unit.shield, true), false)
        group.add(troop)
        troop.scale.setScalar(r * 0.52)
        troop.position.set(r * 0.96, r * 0.82, -r * 0.31)
        troop.rotation.x = -0.8
        node.model = troop
      }
    }
    const coords = new Map(markers.filter((m) => !m.item.orbit).map((m) => [m.item.system, m.origin]))
    for (const { a, b } of data.links) {
      const from = coords.get(a),
        to = coords.get(b)
      if (!from || !to) continue
      line(table, [from, to], 0xafd6de, 0.52)
      const gate = new T.Mesh(
        new T.OctahedronGeometry(compact ? 2.9 : 4.2),
        new T.MeshBasicMaterial({ color: 0xf9d894, wireframe: true }),
      )
      gate.position.lerpVectors(from, to, 0.5)
      table.add(gate)
      paths.push(gate)
    }
    const trace = new T.Group()
    table.add(trace)
    const ray = line(trace, [V(), V()], 0xffdb82, 1)
    const comet = halo(trace, V(), 28, 0xffd77e, 1.55)
    preview = { trace, ray, comet }
    update(chosen)
  }
  function update(opts) {
    chosen = opts
    if (!opts || !preview) return
    for (const m of markers) {
      const { key } = m.item
      m.anchor = opts.anchors.get(key)
      m.label = m.anchor?.querySelector('.wg-name')
      m.group.visible = !opts.hidden.has(key)
      if (m.accent) m.accent.visible = opts.current === key || opts.destinations.has(key)
    }
    const a = markers.find((m) => m.item.key === opts.trace?.[0])
    const b = markers.find((m) => m.item.key === opts.trace?.[1])
    preview.trace.visible = !!(a && b && a !== b)
    if (preview.trace.visible) {
      preview.from = a.origin
      preview.to = b.origin
      preview.ray.geometry.setFromPoints([a.origin, b.origin])
      preview.ray.frustumCulled = false
    }
    placeLabels = true
    dirty = true
  }
  function recenter(key, zoom = 1) {
    const focus = markers.find((m) => m.item.key === key)
    source = { ...cameraState }
    started = performance.now()
    Object.assign(target, neutral, focus ? { zoom, dx: focus.origin.x, dy: focus.origin.z } : null)
    dirty = true
  }
  function move(change) {
    placeLabels = true
    source = null
    Object.assign(cameraState, change)
    cameraState.zoom = clamp(cameraState.zoom, 0.8, 3.8)
    cameraState.dx = clamp(cameraState.dx, -width * 0.52, width * 0.52)
    cameraState.dy = clamp(cameraState.dy, -height * 0.55, height * 0.55)
    cameraState.turn = clamp(cameraState.turn, -0.58, 0.58)
    cameraState.lean = clamp(cameraState.lean, -0.2, 0.29)
    dirty = true
  }
  // Keep the Atlas anchors fixed. Only the captions may move or yield space.
  function captions() {
    const visible = markers.filter((m) => m.group.visible && m.anchor)
    const boxes = visible.map((m) => [m.x - m.r - 2, m.y - m.r - 2, m.x + m.r + 2, m.y + m.r + 2])
    const priority = (m) =>
      m.item.key === chosen.current
        ? 4
        : chosen.destinations.has(m.item.key)
          ? 3
          : m.item.unit
            ? 2
            : m.item.anonymous
              ? 0
              : 1
    const labels = visible.filter((m) => m.label).sort((a, b) => priority(b) - priority(a))
    for (const m of labels) {
      const w = m.label.offsetWidth,
        h = m.label.offsetHeight,
        r = m.r + 3
      const candidates = [
        [0, r],
        [0, -r - h],
        [-r - w / 2, -h / 2],
        [r + w / 2, -h / 2],
        [-w * 0.32, r],
        [w * 0.32, r],
        [-w * 0.32, -r - h],
        [w * 0.32, -r - h],
        [-r - w / 2, 0],
        [r + w / 2, 0],
      ]
      let fit = false
      for (const [x, y] of candidates) {
        const left = m.x + x - w / 2,
          top = m.y + y,
          right = left + w,
          bottom = top + h
        if (left < 1 || right > width - 1 || top < 1 || bottom > height - 43) continue
        if (boxes.some((b) => right > b[0] && left < b[2] && bottom > b[1] && top < b[3])) continue
        boxes.push([left - 2, top - 1, right + 2, bottom + 1])
        m.label.style.left = 'calc(50% + ' + x + 'px)'
        m.label.style.top = 'calc(50% + ' + y + 'px)'
        fit = true
        break
      }
      if (!fit) {
        m.label.style.left = '50%'
        m.label.style.top = 'calc(50% + ' + r + 'px)'
      }
      m.anchor.classList.toggle('wg-compact', !fit && !m.item.unit)
    }
  }
  function draw(now) {
    if (closed) return
    if ((!visible && !dirty) || document.hidden || !width || !data || !height) return
    if (!dirty && !source && (motion.matches || now - previous < 40)) return
    if (!motion.matches) time += Math.min(0.075, (now - previous) / 1000)
    previous = now
    dirty = false
    if (source) {
      placeLabels = true
      const f = motion.matches ? 1 : ease(0, 660, now - started)
      for (const k of Object.keys(target)) cameraState[k] = source[k] + (target[k] - source[k]) * f
      if (f === 1) source = null
    }
    const { zoom, turn, lean, dx, dy } = cameraState
    camera.position.set(dx, 3000, dy + 1300 + lean * 4000)
    camera.lookAt(dx, 0, dy)
    camera.zoom = zoom
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    table.rotation.y = turn
    table.updateMatrixWorld()
    dial.rotation.y = time * 0.012
    for (const gate of paths) gate.rotation.y = time * 0.52
    if (preview.trace.visible)
      preview.comet.position.lerpVectors(preview.from, preview.to, motion.matches ? 0.5 : (time * 0.32) % 1)
    for (const m of markers) {
      if (!m.group.visible) continue
      m.body?.rotate(time * 2.9 + (m.seed % 215))
      if (m.light) {
        const angle = (m.seed % 40) + time * 0.37,
          r = m.body.mesh.scale.x * 1.65
        m.light.position.set(Math.cos(angle) * r, 0, Math.sin(angle) * r)
      }
      if (m.model) {
        if (m.item.orbit) {
          m.model.position.y = 4 + 3 * Math.sin(time * 1.3)
          m.model.rotation.y = 0.31 + Math.sin(time) * 0.087
        } else m.model.userData.animate?.(time)
      }
      if (m.anchor && placeLabels) {
        const p = m.origin.clone().applyMatrix4(table.matrixWorld).project(camera)
        const x = (0.5 + 0.5 * p.x) * width,
          y = (0.5 - 0.5 * p.y) * height
        const transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0)'
        if (m.anchor.style.transform !== transform) m.anchor.style.transform = transform
        m.x = x
        m.y = y
        m.r = (m.body?.mesh.scale.x ?? (m.item.orbit ? 14 : 10)) * zoom
        m.anchor.style.setProperty('--pin-r', m.r.toFixed(1) + 'px')
      }
    }
    if (placeLabels) {
      captions()
      placeLabels = false
    }
    renderer.render(scene, camera)
  }
  function loop(now) {
    try {
      draw(now)
    } catch {
      fail()
      return
    }
    frame = requestAnimationFrame(loop)
  }
  function lost(e) {
    e.preventDefault()
    fail()
  }
  canvas.addEventListener('webglcontextlost', lost)
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)
  const watch = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    dirty = true
  })
  watch.observe(canvas)
  const fingers = new Map()
  const distance = () => {
    const [a, b] = fingers.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  const inputs = {
    pointerdown(e) {
      canvas.setPointerCapture(e.pointerId)
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    },
    pointermove(e) {
      const p = fingers.get(e.pointerId)
      if (!p) return
      const d = fingers.size === 2 ? distance() : 0
      const x = e.clientX - p.x,
        y = e.clientY - p.y
      p.x = e.clientX
      p.y = e.clientY
      const c = cameraState
      if (d) move({ zoom: (c.zoom * distance()) / d })
      else if (c.zoom > 1.1 || e.shiftKey) move({ dx: c.dx - x / c.zoom, dy: c.dy - y / c.zoom })
      else move({ turn: c.turn + x * 0.004, lean: c.lean + y * 0.003 })
    },
    lostpointercapture(e) {
      fingers.delete(e.pointerId)
    },
    dblclick() {
      recenter()
    },
    wheel(e) {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        move({ zoom: cameraState.zoom * Math.exp(-e.deltaY * 0.004) })
      }
    },
  }
  for (const [name, handler] of Object.entries(inputs)) canvas.addEventListener(name, handler, { passive: false })
  frame = requestAnimationFrame(loop)
  return {
    load(model, options) {
      data = model
      chosen = options
      resize()
      Object.assign(cameraState, neutral, { zoom: model.region ? 0.66 : 1.13, turn: model.region ? 0.22 : -0.09 })
      recenter()
    },
    update,
    recenter,
    zoom(amount) {
      move({ zoom: cameraState.zoom * amount })
    },
    dispose() {
      closed = true
      cancelAnimationFrame(frame)
      watch.disconnect()
      resizeObserver.disconnect()
      for (const [name, handler] of Object.entries(inputs)) canvas.removeEventListener(name, handler)
      canvas.removeEventListener('webglcontextlost', lost)
      release(scene)
      for (const tex of textures.values()) tex.dispose()
      textures.clear()
      renderer.dispose()
      if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
    },
  }
}
