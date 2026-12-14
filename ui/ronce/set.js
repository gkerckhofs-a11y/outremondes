import * as T from 'three'
import { makeShip } from './ships'
import { makeTerrain } from './terrain'
import { makeLegion } from './legions'
import {
  V,
  PI,
  tau,
  rand,
  clamp,
  mix,
  ease,
  line,
  halo,
  ring,
  orbitalDial,
  stars,
  planet,
  engineTrails,
} from './cosmos'
import { chart as drill } from './exercise'

export function makeSet(renderer, tex, labels, onSystem) {
  const world = new T.Scene(),
    camera = new T.PerspectiveCamera(38, 1, 0.1, 610)
  const backdrop = stars(world)
  const sky = new T.HemisphereLight(0xfff1de, 0x354565, 1.56)
  const key = new T.DirectionalLight(0xffe6be, 2.4)
  key.position.set(-6, 10, 5)
  const fill = new T.DirectionalLight(0x9dbfff, 1.48)
  fill.position.set(6, 5, -4)
  const edge = new T.DirectionalLight(0xf8c77d, 1.55)
  edge.position.set(-5, 3, -7)
  world.add(camera, sky, key, fill, edge)
  const space = new T.Group(),
    map = new T.Group(),
    land = new T.Group()
  world.add(space, map, land)
  const vista = new T.Group()
  camera.add(vista)
  vista.scale.setScalar(4.3)
  backdrop.scale.setScalar(3.35)
  backdrop.material.size *= 3.35
  const ronce = planet(tex)
  ronce.mesh.scale.setScalar(11)
  ronce.mesh.rotation.z = -0.42
  vista.add(ronce.mesh)
  const sun = halo(vista, V(-11, 5, -36), 26, 0xffb575, 1)
  halo(sun, V(), 1, 0xffe0b2, 0.8, 0.013)
  for (let i = 0; i < 36; i++) {
    const p = halo(
      vista,
      V(rand() * 45 - 22, rand() * 17 - 8, -34 - rand() * 12),
      0.3 + rand() ** 3 * 1.6,
      rand() > 0.42 ? 0xb7d8ff : 0xffdca2,
      0.85,
    )
    if (i < 10) halo(p, V(), 1.7, 0xf5ebca, 0.6, 0.03)
  }
  const fleet = [true, false, false].map((hero) => {
    const ship = makeShip('valdrenn', hero)
    space.add(ship)
    if (!hero) ship.scale.setScalar(0.41)
    return [ship, engineTrails(ship)]
  })
  const dial = orbitalDial(space, 11, -2.8, 0.47)
  dial.rotation.x = 0.04
  const mapDial = orbitalDial(map, 11, -0.5, 0.4)
  const sat = new T.Group()
  map.add(sat)
  const positions = {},
    badges = []
  for (const s of drill.systems) {
    const pos = V()
    positions[s.id] = pos
    const holder = new T.Group()
    map.add(holder)
    const isGate = s.id === 'halys' || s.id === 'solance'
    const color = isGate ? 0xffd588 : s.id === 'meros' ? 0x84edcc : 0x9bccff
    const core = new T.Mesh(
      new T.SphereGeometry(isGate ? 0.18 : 0.12, 14, 10),
      new T.MeshBasicMaterial({ color: 0xfff7db }),
    )
    holder.add(core)
    halo(holder, V(), isGate ? 3.5 : 2.4, color, 1.23)
    halo(holder, V(), isGate ? 4 : 2.5, color, 0.87, 0.04)
    halo(holder, V(), 0.66, color, 0.76, 3.8)
    ring(holder, 0.51, 0, color, 0.88)
    if (isGate) {
      ring(holder, 0.73, 0, color, 0.55)
      ring(holder, 1.05, 0, color, 0.35)
    }
    const pin = document.createElement('button')
    pin.className = 'ronce-pin' + (isGate ? ' ronce-gate' : '')
    pin.type = 'button'
    pin.textContent = s.name
    pin.setAttribute('aria-label', 'Consulter le système ' + s.name)
    labels.append(pin)
    pin.onclick = () => onSystem(s)
    badges.push({ s, holder, pin, pos })
  }
  const links = drill.gates.map(([a, b]) => {
    const main = [a, b].includes('solance') && [a, b].includes('halys')
    const mesh = line(map, [V(), V()], main ? 0xffda86 : 0x96bad1, main ? 1 : 0.47)
    const jewel = new T.Mesh(
      new T.OctahedronGeometry(main ? 0.115 : 0.085),
      new T.MeshBasicMaterial({ color: main ? 0xf9dbac : 0x86a9c8, wireframe: true }),
    )
    map.add(jewel)
    return { a, b, mesh, jewel }
  })
  const voyager = makeShip('sereim', true),
    jets = engineTrails(voyager)
  sat.add(voyager)
  voyager.scale.setScalar(0.33)
  halo(sat, V(-1.5, 0, 0), 3.7, 0x63c7ff, 0.63)
  const trails = Array.from({ length: 44 }, (_, i) => halo(map, V(), 0.6, 0x80eaff, 0.8))
  const chartPath = line(
    map,
    Array.from({ length: 65 }, () => V()),
    0x94ecff,
    0.9,
  )
  const curve = (u) =>
    positions.halys
      .clone()
      .lerp(positions.solance, u)
      .add(V(2.7 * Math.sin(u * PI), 0.45 + 1.65 * Math.sin(u * PI), -0.1))
  const terrain = makeTerrain()
  land.add(terrain)
  const tokens = ['valdrenn', 'ordan'].map((h, i) => {
    const root = makeLegion(h, tex[h])
    land.add(root)
    root.rotation.y = i ? PI : 0
    const base = new T.Group()
    land.add(base)
    const tint = i ? 0xff8355 : 0x4bf3dc
    ring(base, 1.91, 0, tint, 0.9)
    ring(base, 2.01, 0, tint, 0.46)
    const contact = new T.Mesh(
      new T.CircleGeometry(2.06, 50),
      new T.MeshBasicMaterial({ color: 0x260d08, transparent: true, opacity: 0.46, depthWrite: false }),
    )
    contact.rotation.x = -PI / 2
    contact.position.y = -0.018
    base.add(contact)
    return { root, base }
  })
  const disc = orbitalDial(land, 13, -1.7, 0.45)
  const arrows = [0, 1].map((i) => {
    const color = i ? 0xffd297 : 0xaeffe4
    const group = new T.Group()
    land.add(group)
    for (let k = 0; k < 8; k++) {
      let x = i ? 8 - k * 0.9 : -8 + k * 0.9
      line(
        group,
        [V(x + (i ? 0.28 : -0.28), 0.125, -0.27), V(x, 0.125, 0), V(x + (i ? 0.28 : -0.28), 0.125, 0.27)],
        color,
        0.8,
      )
    }
    return group
  })
  const lamp = new T.PointLight(0xffbe6c, 0, 8, 1.5)
  land.add(lamp)
  const bursts = [18.4, 19.5, 20.72, 21.64, 22.17].map((t, i) => {
    const count = 140,
      geom = new T.BufferGeometry(),
      pts = new Float32Array(count * 6)
    const dirs = Array.from({ length: count }, () => {
      const a = rand() * tau
      return V(Math.sin(a) * (1 + rand() * 2.9), rand() * 6.6 + 0.6, Math.cos(a) * (1 + rand() * 4))
    })
    geom.setAttribute('position', new T.BufferAttribute(pts, 3))
    const rays = new T.LineSegments(
      geom,
      new T.LineBasicMaterial({
        color: i % 2 ? 0xa9d9ff : 0xffcc77,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    )
    rays.frustumCulled = false
    const fx = new T.Group()
    land.add(fx)
    fx.position.set(((i % 3) - 1) * 0.58, 0.65 + rand() * 0.65, ((i % 2) - 0.5) * 1.3)
    fx.add(rays)
    const flash = halo(fx, V(), 9, i % 2 ? 0x9aceff : 0xffaf55, 1.5)
    const stripe = halo(fx, V(), 21, 0xffcea5, 0.95, 0.045)
    const wave = ring(fx, 1, 0, 0xffe0a6, 0.82)

    return (time) => {
      const u = (time - t) / 1.3
      fx.visible = u >= 0 && u < 1

      if (!fx.visible) return
      const f = Math.exp(-8 * u)
      lamp.position.copy(fx.position)
      lamp.color.setHex(i % 2 ? 0x9dccff : 0xffbe6c)
      flash.material.opacity = 1.44 * f
      stripe.material.opacity = 0.92 * f
      lamp.intensity = 40 * f
      wave.scale.setScalar(0.5 + u * 6.8)
      wave.material.opacity = 0.98 * Math.pow(1 - u, 3)
      const arr = geom.attributes.position.array
      for (let j = 0; j < count; j++) {
        const d = dirs[j]
        for (let k = 0; k < 2; k++) {
          const v = u + 0.025 * k,
            idx = j * 6 + k * 3
          arr[idx] = d.x * v
          arr[idx + 1] = Math.max(-fx.position.y + 0.1, v * (d.y - v * 4.6))
          arr[idx + 2] = d.z * v
        }
      }
      geom.attributes.position.needsUpdate = true
      rays.material.opacity = (1 - u) ** 1.6
    }
  })
  const dustGeo = new T.BufferGeometry(),
    bits = []
  for (let i = 0; i < 270; i++) bits.push((rand() - 0.5) * 26, rand() * 5.4, (rand() - 0.5) * 16)
  dustGeo.setAttribute('position', new T.Float32BufferAttribute(bits, 3))
  const dust = new T.Points(
    dustGeo,
    new T.PointsMaterial({
      color: 0xffce81,
      size: 0.036,
      transparent: true,
      opacity: 0.67,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  land.add(dust)
  let w = 1,
    h = 1,
    mobile = false,
    ratio = 1
  function resize() {
    w = Math.max(1, labels.clientWidth)
    h = Math.max(1, labels.clientHeight)
    ratio = w / h
    mobile = ratio < 0.87
    camera.aspect = ratio
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.8, Math.sqrt(2350000 / (w * h))))
    renderer.setSize(w, h, false)
    for (const { s, holder, pos } of badges) {
      const { x, y } = mobile ? s.mob : s.xy
      pos.set(mobile ? (x - 200) * 0.052 : (x - 500) * 0.027, 0, mobile ? (y - 265) * 0.051 : (y - 265) * 0.023)
      holder.position.copy(pos)
    }
    for (const { a, b, mesh, jewel } of links) {
      mesh.geometry.setFromPoints([positions[a], positions[b]])
      mesh.frustumCulled = false
      jewel.position.lerpVectors(positions[a], positions[b], 0.5)
    }
    chartPath.geometry.setFromPoints(Array.from({ length: 65 }, (_, i) => curve(i / 64)))
    chartPath.frustumCulled = false
  }
  resize()
  function view(target, dist, angle, elev, pan = 0) {
    camera.position
      .copy(target)
      .add(
        V(Math.sin(angle) * Math.cos(elev), Math.sin(elev), Math.cos(angle) * Math.cos(elev)).multiplyScalar(
          dist,
        ),
      )
    camera.lookAt(target)
    camera.setViewOffset(w, h, 0, h * (pan + (mobile ? 0.107 : 0)), w, h)
    camera.updateMatrixWorld()
  }
  function paint(t, ix, control, drag) {
    const turn = drag.x,
      tilt = drag.y,
      gain = drag.zoom
    space.visible = ix === 0
    map.visible = ix === 1
    land.visible = ix >= 2
    vista.visible = ix <= 1
    backdrop.rotation.y = t * 0.0046
    backdrop.rotation.z = 0.27
    for (const { pin } of badges) pin.hidden = ix !== 1
    if (ix === 0) {
      const u = t / 6
      view(
        V(0.4, 0, 0),
        mix(14.8, 11.7, u) * Math.max(1, 1.33 / ratio) * gain,
        -0.62 + u * 0.88 + turn,
        0.37 - u * 0.13 + tilt,
        0.062,
      )
      ronce.mesh.position.set(mobile ? 4.8 - u * 2.7 : 9 - u * 5, mobile ? 2.54 + u * 1.6 : 1.6 + u * 2, -32)
      ronce.mesh.scale.setScalar(mobile ? 8.7 : 11.35)
      ronce.rotate(t)
      dial.rotation.y = t * 0.016
      dial.position.set(3, -0.25, -3)
      for (let i = 0; i < 3; i++) {
        const [ship, jets] = fleet[i]
        if (!i) ship.position.set((u - 0.5) * 1.35, 0.17 * Math.sin(u * PI), 0)
        if (i === 1) ship.position.set(-5.4 + u * 2, 1.8, -5.7)
        if (i === 2) ship.position.set(5.1 + u * 1.7, -1.3, -4.7)
        ship.rotation.z = 0.055 + 0.035 * Math.sin(t * 0.8 + i)
        ship.rotation.x = -0.14 + 0.078 * Math.sin(t * 0.68 + i)
        ship.rotation.y = -0.075 + i * 0.033
        jets(t + i)
      }
    } else if (ix === 1) {
      const u = clamp((t - 6) / 6),
        k = ease(0.1, 0.9, u),
        pulse = Math.sin(u * PI)
      ronce.mesh.position.set(44, 23, -60)
      ronce.mesh.scale.setScalar(12)
      ronce.rotate(t)
      const focus = curve(k)
      if (mobile) view(V(0, 0, 2.6), Math.max(h < 705 ? 78 : 65, 30 / ratio) * gain, turn, 1.18 + tilt, 0.003)
      else
        view(
          V(0, 0, 1.1).lerp(focus, 0.17 * pulse),
          (25.3 - 3.5 * pulse) * Math.max(1, 1.66 / ratio) * (h < 510 ? 1.26 : 1) * gain,
          -0.19 + 0.26 * u + turn,
          1.01 - 0.18 * pulse + tilt,
          0.06,
        )
      mapDial.rotation.y = -t * 0.032
      sat.position.copy(focus)
      const d = curve(k + 0.002)
        .sub(focus)
        .normalize()
      sat.rotation.order = 'YXZ'
      sat.rotation.y = Math.atan2(-d.z, d.x)
      sat.rotation.z = Math.asin(d.y)
      jets(t)
      trails.forEach((s, i) => {
        const a = k - (i + 1) * 0.004
        s.visible = a > 0
        s.position.copy(curve(a))
        s.material.opacity = (1 - i / trails.length) * 0.64 * (1 - ease(0.9, 1, u))
        s.scale.setScalar(0.25 + (1 - i / trails.length) * 0.36)
      })
      for (const { pin, pos } of badges) {
        const p = pos.clone().project(camera)
        pin.style.left = (0.5 + 0.5 * p.x) * w + 'px'
        pin.style.top = (0.5 - 0.5 * p.y) * h + 9 + 'px'
        pin.hidden = p.x < -0.92 || p.x > 0.92 || p.y > 0.774 || p.y < (mobile ? -0.25 : -0.485)
      }
    } else {
      const u = ease(12.25, 18.3, t),
        v = ease(22, 25.9, t),
        fin = ease(24, 30, t)
      const won = control === 'victoire'
      const l = mix(-7.8, -1.93, u) + v * (won ? 2.16 : -5.5),
        r = mix(4.9, 1.93, u) + v * (won ? 6.5 : -1.6)
      const size = Math.max(1, 1.43 / ratio)
      const clash = ease(16.1, 19.7, t) * (1 - ease(21.3, 25.45, t))
      const dist = mobile
        ? (43 - 23 * u + 8.8 * v) * (0.64 / ratio) ** 0.97
        : (25.65 - 4 * u - 8.3 * clash + 3 * v - fin * 3.1) * size
      view(
        V(-0.95 * (1 - u), 0.88 + 0.77 * clash, 0.2),
        dist * gain,
        -0.26 * (1 - u) + 0.17 * clash + fin * 0.27 + turn,
        0.55 - 0.16 * u - 0.14 * clash + 0.18 * v + tilt,
        0.075,
      )
      tokens.forEach(({ root, base }, i) => {
        const x = i ? r : l
        root.position.set(x, 0.104 + 0.029 * Math.sin(x * 9 + i), i ? -0.19 : 0.26)
        base.position.set(x, 0.091, root.position.z)
        root.rotation.y = (i ? PI : 0) + 0.07 * Math.sin(t * 0.64 + i)
        root.userData.animate(t)
        base.visible = true
        arrows[i].visible = t < 17.3
        if ((won && i === 1) || (!won && i === 0)) {
          const sc = 1 - ease(24.1, 25.65, t)
          root.scale.setScalar(sc)
          base.scale.setScalar(sc)
        } else {
          root.scale.setScalar(1)
          base.scale.setScalar(1)
        }
      })
      lamp.intensity = 0
      for (const b of bursts) b(t)
      disc.rotation.y = t * 0.021
      dust.position.set(Math.sin(t * 0.7) * 1.3, -0.42 + 0.3 * Math.cos(0.82 * t), Math.sin(t * 0.34) * 1.7)
      dust.material.opacity = 0.24 + 0.57 * clash
    }
    key.intensity = land.visible ? 2.05 : 2.4
    sky.intensity = land.visible ? 1.22 : 1.55
    fill.intensity = land.visible ? 0.95 : 1.58
    renderer.render(world, camera)
  }
  return { resize, paint, world }
}
