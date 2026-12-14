import * as T from 'three'
import { clamp } from './cosmos'
import { makeSet } from './set'

// The canvas belongs to this one exercise. Never attach gestures to the page
// or share a WebGL context with the campaign map.
export function mountStage(host, labels, onSystem, onReady, onFailure) {
  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-label', 'Reconstitution en trois dimensions des manœuvres de Ronce')
  canvas.tabIndex = 0
  host.append(canvas)
  const drag = { x: 0, y: 0, zoom: 1 }
  const textures = new Set()
  const aborter = new AbortController()
  let renderer,
    scene,
    observer,
    disposed = false,
    draw = 0
  let time = 0,
    phase = 0,
    verdict = 'victoire'
  function dispose() {
    if (disposed) return
    disposed = true
    aborter.abort()
    observer?.disconnect()
    cancelAnimationFrame(draw)
    labels.replaceChildren()
    const resources = new Set()
    scene?.world.traverse((node) => {
      if (node.geometry) resources.add(node.geometry)
      if (!node.material) return
      for (const m of [node.material].flat()) {
        resources.add(m)
        if (m.map) textures.add(m.map)
      }
    })
    for (const obj of resources) obj.dispose()
    for (const tex of textures) tex.dispose()
    renderer?.dispose()
    if (renderer && !renderer.getContext().isContextLost()) renderer.forceContextLoss()
    canvas.remove()
  }
  function failed() {
    if (disposed) return
    dispose()
    onFailure()
  }
  function reset() {
    drag.x = drag.y = 0
    drag.zoom = 1
  }
  function paint(t, index, outcome) {
    if (index !== phase && (phase < 2 || index < 2)) reset()
    time = t
    phase = index
    verdict = outcome
    if (!scene || disposed) return
    try {
      scene.paint(time, phase, verdict, drag)
    } catch {
      failed()
    }
  }
  function redraw() {
    if (!draw && !disposed)
      draw = requestAnimationFrame(() => {
        draw = 0
        paint(time, phase, verdict)
      })
  }
  function listen(type, handler) {
    canvas.addEventListener(type, handler, { signal: aborter.signal, passive: false })
  }
  const fingers = new Map()
  const point = (e) => [e.clientX, e.clientY]
  function distance() {
    const [[x, y], [a, b]] = [...fingers.values()]
    return Math.hypot(x - a, y - b)
  }
  listen('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId)
    fingers.set(e.pointerId, point(e))
  })
  listen('pointermove', (e) => {
    const old = fingers.get(e.pointerId)
    if (!old) return
    const before = fingers.size > 1 ? distance() : 0
    fingers.set(e.pointerId, point(e))
    if (fingers.size > 1) drag.zoom = clamp((drag.zoom * before) / Math.max(1, distance()), 0.58, 1.52)
    else {
      drag.x = clamp(drag.x + (e.clientX - old[0]) * 0.005, -1.08, 1.08)
      drag.y = clamp(drag.y + (e.clientY - old[1]) * 0.004, -0.18, 0.32)
    }
    redraw()
  })
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    listen(name, (e) => fingers.delete(e.pointerId))
  listen('dblclick', () => {
    reset()
    redraw()
  })
  listen('wheel', (e) => {
    if (!document.fullscreenElement && document.activeElement !== canvas) return
    e.preventDefault()
    drag.zoom = clamp(drag.zoom * Math.exp(e.deltaY * 0.0007), 0.58, 1.52)
    redraw()
  })
  listen('keydown', (e) => {
    switch (e.key) {
      case 'ArrowLeft':
        drag.x = clamp(drag.x - 0.1, -1.08, 1.08)
        break
      case 'ArrowRight':
        drag.x = clamp(drag.x + 0.1, -1.08, 1.08)
        break
      case 'ArrowUp':
        drag.y = clamp(drag.y + 0.05, -0.18, 0.32)
        break
      case 'ArrowDown':
        drag.y = clamp(drag.y - 0.05, -0.18, 0.32)
        break
      case '+':
        drag.zoom = clamp(drag.zoom - 0.1, 0.58, 1.52)
        break
      case '-':
        drag.zoom = clamp(drag.zoom + 0.1, 0.58, 1.52)
        break
      case 'Home':
        reset()
        break
      default:
        return
    }
    e.preventDefault()
    redraw()
  })

  async function load() {
    const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
    if (!context) return failed()
    renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
    listen('webglcontextlost', failed)
    renderer.outputColorSpace = T.SRGBColorSpace
    const loader = new T.TextureLoader()
    const maps = {}
    const layers = ['relief', 'ombrage', 'humidite', 'nuages']
    await Promise.all(
      [...layers, 'valdrenn', 'ordan'].map(async (name) => {
        const ground = layers.includes(name)
        const tex = await loader.loadAsync(
          ground ? '/art/observatoire/' + name + '.webp' : '/art/' + name + '.png',
        )
        if (disposed) return tex.dispose()
        if (ground) tex.wrapS = tex.wrapT = T.RepeatWrapping
        else tex.colorSpace = T.SRGBColorSpace
        textures.add(tex)
        maps[name] = tex
      }),
    )
    if (disposed) return
    scene = makeSet(renderer, maps, labels, onSystem)
    observer = new ResizeObserver(() => {
      if (disposed) return
      scene.resize()
      redraw()
    })
    observer.observe(host)
    paint(time, phase, verdict)
    if (!disposed) onReady()
  }
  load().catch(failed)
  return { dispose, paint, reset }
}
