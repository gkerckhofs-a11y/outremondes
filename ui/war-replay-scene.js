import * as T from 'three'
import { makeLegion } from './ronce/legions'
import { makeShip } from './ronce/ships'
import { makeTerrain } from './ronce/terrain'
import { V, PI, clamp, ease, mix, engineTrails, halo, orbitalDial, planet, ring, stars } from './ronce/cosmos'

// One piece represents a whole formation. No model or effect is sized by headcount.
function makePiece(scene, track, crest, right) {
  const orbital = track.origin.orbital,
    root = new T.Group()
  const model = orbital
    ? makeShip(crest ? track.house.id : 'neutral', true, crest)
    : makeLegion(track.house.id, crest)
  root.add(model)
  scene.add(root)
  let jets
  if (orbital) {
    jets = engineTrails(model)
    model.scale.setScalar(0.52)
  } else {
    ring(root, 1.94, 0.04, 0xffdb94, 0.92)
    const disk = new T.Mesh(
      new T.CircleGeometry(2.07, 56),
      new T.MeshBasicMaterial({ color: 0x240c06, transparent: true, opacity: 0.6, depthWrite: false }),
    )
    disk.rotation.x = -PI / 2
    root.add(disk)
  }
  const sign = right ? 1 : -1
  const onSite = track.site?.id === track.origin.id
  const moving = !!track.destination && track.destination.id !== track.origin.id
  const leaves = track.destination && track.site && track.destination.id !== track.site.id
  return (time, joined) => {
    const approach = ease(0.75, 5.25, time),
      after = ease(7.5, 10.7, time)
    const near = orbital ? 3.27 : 2
    let x = 0
    if (joined) {
      x = sign * mix(onSite ? near : 6.35, near, approach)
      x = mix(x, leaves ? sign * 7.9 : 0, after)
    } else if (track.site) {
      x = mix(onSite ? 0 : -5, 0, approach)
      if (leaves) x = mix(x, onSite ? 5 : -5, after)
    } else if (moving) {
      x = mix(-4.3, 4.3, ease(0.9, 10.4, time))
    }
    const turn = leaves && (joined || !onSite) ? ease(7.45, 8.5, time) : 0
    root.rotation.y = (right ? PI : 0) + turn * PI + (orbital ? 0.1 : 0.045) * Math.sin(time * 0.7)
    root.position.set(x, orbital ? 0.13 * Math.sin(time) + sign * 0.26 : 0.11, sign * (orbital ? 0.72 : 0.16))
    const removed = !track.destination || (joined && right && leaves)
    root.scale.setScalar(removed ? 1 - ease(8.65, 10.6, time) : 1)
    if (orbital) {
      model.rotation.z = 0.08 * Math.sin(time * 1.7)
      model.rotation.x = -0.07 * Math.cos(time * 0.91)
      jets(time)
    } else model.userData.animate(time)
  }
}

function makePulse(scene, orbital) {
  const fx = new T.Group()
  fx.position.y = orbital ? 0.05 : 1
  scene.add(fx)
  const flare = halo(fx, V(), 9, 0xffaf55, 1.5)
  const streak = halo(fx, V(), 19, 0xffebb2, 0.96, 0.035)
  const wave = ring(fx, 1, 0, 0xffe6c6, 0.82)
  const light = new T.PointLight(0xffc97e, 0, 10, 1.5)
  scene.add(light)
  const particles = new T.BufferGeometry(),
    offsets = []
  for (let i = 0; i < 118; i++) {
    const theta = i * 2.39996,
      y = (2 * i) / 118 - 1,
      r = Math.sqrt(1 - y * y)
    offsets.push(r * Math.cos(theta), orbital ? y : Math.abs(y), r * Math.sin(theta))
  }
  particles.setAttribute('position', new T.Float32BufferAttribute(offsets, 3))
  const sparks = new T.Points(
    particles,
    new T.PointsMaterial({
      color: 0xffe9ad,
      size: 0.069,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  fx.add(sparks)
  return (time) => {
    // Smooth, spaced light changes on a purely illustrative model.
    const delta = time - 4.9
    fx.visible = delta >= 0 && delta < 3.0
    light.intensity = 0
    if (!fx.visible) return
    const u = (delta % 1.5) / 1.5
    const peak = ease(0, 0.15, u) * (1 - ease(0.13, 0.74, u))
    fx.position.z = 0.3 * Math.sin(time * 4)
    light.position.copy(fx.position)
    light.intensity = 18 * peak
    flare.material.opacity = peak
    streak.material.opacity = 0.85 * peak
    wave.scale.setScalar(0.35 + u * 5.7)
    wave.material.opacity = peak * 0.76
    sparks.scale.setScalar(0.04 + 3.1 * u)
    sparks.material.opacity = peak
  }
}

/** @param {HTMLCanvasElement} canvas
 *  @param {import('../lib/war-replay-3d').WarTrack[]} tracks
 *  @param {AbortSignal} signal */
export async function makeReplayScene(canvas, tracks, signal) {
  const focus = tracks[0],
    orbital = focus.origin.orbital,
    joined = tracks.length > 1
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!gl) throw new Error('WebGL 2 indisponible')
  const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(38, 1, 0.1, 480)
  const textures = new Set(),
    loader = new T.TextureLoader()
  let observer
  signal.addEventListener(
    'abort',
    () => {
      observer?.disconnect()
      const resources = new Set()
      scene.traverse((node) => {
        if (node.geometry && !node.isSprite) resources.add(node.geometry)
        if (node.material) {
          resources.add(node.material)
          if (node.material.map) textures.add(node.material.map)
        }
      })
      for (const obj of resources) obj.dispose()
      for (const tex of textures) tex.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
    { once: true },
  )

  async function load(url, crest) {
    if (!url) return null
    const tex = await loader.loadAsync(url).catch(() => null)
    if (!tex) return null
    if (signal.aborted) {
      tex.dispose()
      return null
    }
    textures.add(tex)
    if (crest) tex.colorSpace = T.SRGBColorSpace
    else tex.wrapS = tex.wrapT = T.RepeatWrapping
    return tex
  }
  const names = ['relief', 'ombrage', 'humidite', 'nuages']
  // Two pieces in close-up. All additional formations remain in the register.
  const shown = tracks.slice(0, 2)
  const [crests, maps] = await Promise.all([
    Promise.all(shown.map((t) => load(t.house.shield, true))),
    orbital ? Promise.all(names.map((n) => load('/art/observatoire/' + n + '.webp', false))) : [],
  ])
  signal.throwIfAborted()
  const sky = new T.HemisphereLight(0xfff1de, 0x354565, 1.36)
  const key = new T.DirectionalLight(0xffe6be, 2.1)
  key.position.set(-6, 10, 5)
  const edge = new T.DirectionalLight(0xffd49a, 1.55)
  edge.position.set(-5, 3, -7)
  const cool = new T.DirectionalLight(0xbdd9ff, 1.19)
  cool.position.set(6, 5, -4)
  scene.add(key, edge, cool, sky, camera)
  const starscape = stars(scene)
  const dial = orbitalDial(scene, orbital ? 11 : 13, orbital ? -2.8 : -1.7, 0.46)
  let body
  if (orbital) {
    if (maps.every(Boolean)) {
      body = planet(Object.fromEntries(names.map((n, i) => [n, maps[i]])))
      body.mesh.rotation.z = -0.42
      body.mesh.scale.setScalar(34)
      camera.add(body.mesh)
    }
    halo(camera, V(-34, 13, -92), 63, 0xffc580, 0.93)
  } else {
    scene.add(makeTerrain())
  }
  const pieces = shown.map((t, i) => makePiece(scene, t, crests[i], i === 1))
  const pulse = joined && focus.verdict ? makePulse(scene, orbital) : null
  let time = 0,
    angle = 0,
    width = 1,
    height = 1,
    pointer
  function paint(value) {
    if (signal.aborted) return
    time = value
    const ratio = width / height
    const close = ease(1, 5.15, time) * (1 - ease(7.1, 10.6, time))
    const end = ease(8.75, 11.55, time)
    const following = joined && focus.destination && focus.destination.id !== focus.site.id
    const retreat = following ? ease(7.5, 10.7, time) : 0
    const spin = -0.25 + (0.47 * time) / 12 + angle - 0.34 * retreat
    const tilt = orbital ? 0.27 + 0.12 * close : 0.49 - 0.27 * close
    const single = !joined && !focus.site && focus.destination && focus.destination.id !== focus.origin.id
    const target = V(single ? mix(-3.2, 3.2, ease(0.9, 10.4, time)) : -7.9 * retreat, orbital ? 0.18 : 1.55, 0.1)
    const dist = joined
      ? orbital
        ? 23.8 - 7 * close - 10 * end
        : 23 - 10.1 * close - 6 * end
      : single || (!focus.site && focus.destination)
        ? 12
        : 20.5 - 6 * close
    const wide = joined
      ? orbital
        ? 32 - 11 * close - 20 * end
        : 29 - 15 * close - 15 * end
      : single || (!focus.site && focus.destination)
        ? 13
        : 25 - 11 * close
    const distance = mix(
      Math.max(dist, wide / ratio),
      Math.max(orbital ? 11.2 : 10.4, (orbital ? 12 : 9) / ratio),
      retreat,
    )
    camera.position
      .copy(target)
      .add(
        V(Math.sin(spin) * Math.cos(tilt), Math.sin(tilt), Math.cos(spin) * Math.cos(tilt)).multiplyScalar(
          distance,
        ),
      )
    camera.lookAt(target)
    starscape.rotation.y = time * 0.006
    dial.rotation.y = 0.022 * time
    if (body) {
      body.mesh.position.set(Math.min(23, ratio * 16) - 0.64 * time, 6, -106)
      body.rotate(time)
    }
    pieces.forEach((update) => update(time, joined))
    pulse?.(time)
    renderer.render(scene, camera)
  }
  function resize() {
    if (signal.aborted) return
    width = Math.max(1, canvas.clientWidth)
    height = Math.max(1, canvas.clientHeight)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8, Math.sqrt(1850000 / (width * height))))
    renderer.setSize(width, height, false)
    paint(time)
  }
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (!e.isPrimary) return
      canvas.setPointerCapture(e.pointerId)
      pointer = { x: e.clientX, angle }
    },
    { signal },
  )
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (!pointer || !e.isPrimary) return
      angle = clamp(pointer.angle + (e.clientX - pointer.x) * 0.006, -1.15, 1.15)
      paint(time)
    },
    { signal },
  )
  canvas.addEventListener(
    'lostpointercapture',
    () => {
      pointer = null
    },
    { signal },
  )
  canvas.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Home') angle = 0
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        angle = clamp(angle + (e.key === 'ArrowLeft' ? -0.12 : 0.12), -1.15, 1.15)
      else return
      e.preventDefault()
      paint(time)
    },
    { signal },
  )
  observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  return paint
}
