import { armsPath, houseLabel } from '../lib/atlas-heraldry'
import { drawGlobe as globe } from './observatoire-globes'
import { style, decor } from './observatoire-decor'
import { chartSeed } from '../lib/territory-geometry'
import { atlasTabs, atlasWarHref } from '../lib/atlas-routes'

// Isoler les styles et les identifiants du cadran des autres salons du portail.
// Aucun contenu dynamique n’est interpolé dans le gabarit HTML.
export function mountObservatory(root, source, { signedIn, voyages, duchies, travel: preview }) {
  // Seul le bureau authentifié fournit les trajets et les tarifs de ce personnage.
  const travel = signedIn ? preview : undefined
  const routes = new Map(travel?.worlds.map((w) => [w.id, w.routes]))
  const origin = travel?.origin
  const data = { ...source, atlas: source.atlas.filter((s) => s.bodies.length) }
  const template = document.createElement('template')
  template.innerHTML = decor
  const css = document.createElement('style')
  css.textContent = style
  root.replaceChildren(css, template.content.cloneNode(true))
  const $ = (id) => root.getElementById(id),
    all = (s) => [...root.querySelectorAll(s)],
    byId = (id) => data.atlas.find((s) => s.id === id)
  const pi = Math.PI,
    TAU = pi * 2
  const locationQuery = new URLSearchParams(location.search)
  const routeWorld = locationQuery.get('monde'),
    routeSystem = locationQuery.get('systeme')
  const worldSystem = data.atlas.find((s) => s.bodies.some((b) => b.id === routeWorld))
  let sys =
    worldSystem ||
    byId(routeSystem) ||
    data.atlas.find((s) => s.name === origin?.system) ||
    data.atlas.find((s) => s.bodies.some((b) => b.id === 'ronce')) ||
    data.atlas[0]
  let body =
    sys.bodies.find((b) => b.id === routeWorld) || sys.bodies.find((b) => b.id === 'ronce') || sys.bodies[0]
  const galaxy =
    locationQuery.has('galaxie') ||
    (locationQuery.get('vue') !== 'observatoire' && !worldSystem && !byId(routeSystem))
  let mode = galaxy ? 'galaxy' : !worldSystem && byId(routeSystem) ? 'system' : 'world'
  let angle = 0,
    drag = null,
    flight = null,
    job = 0,
    light = !!navigator.connection?.saveData
  let closed = false
  const glyph = window.matchMedia('(prefers-reduced-motion: reduce)')
  const lite = () => light || glyph.matches
  const updateURL = () => {
    const q = new URLSearchParams({ vue: travel ? 'atlas' : 'observatoire' })
    if (mode === 'world') q.set('monde', body.id)
    if (mode === 'system') q.set('systeme', sys.id)
    if (mode === 'galaxy') q.set('galaxie', '1')
    const url = (travel ? '/jeu/voyages?' : '/atlas?') + q.toString()
    if (location.pathname + location.search !== url) history.replaceState(null, '', url)
  }
  function jump(s, b) {
    const a = make('a', 'btn', b)
    a.href = s
    return a
  }
  const ctx = $('scene').getContext('2d'),
    stage = $('stage'),
    scene = $('scene'),
    ribbon = $('ribbon')
  const make = (tag, cls, label) => {
    const el = document.createElement(tag)
    el.className = cls || ''
    if (label) el.textContent = label
    return el
  }
  const btn = (cls, label, fn) => {
    const b = make('button', cls, label)
    b.onclick = fn
    return b
  }
  const imageSrc = (b) => '/planche/paysage/' + encodeURIComponent(b.id)
  const fmt = (n) => String(n).padStart(2, '0')
  function systName(s) {
    return 'Système ' + (/^[aeiouyh]/i.test(s.name.normalize('NFD')) ? 'd’' : 'de ') + s.name
  }
  function ordering(s) {
    return s.bodies
  }
  const subMotion = (x) => x * x * (3 - 2 * x)
  function choose(s, b) {
    fly(b ? 'world' : 'system', s, b || s.bodies[0])
  }
  function step(n) {
    const l = ordering(sys)
    choose(sys, l[(l.indexOf(body) + n + l.length) % l.length])
  }
  function system() {
    fly('system', sys, body)
  }
  function map() {
    fly('galaxy', sys, body)
  }
  function goTop() {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  $('home').href = $('portal').href = signedIn ? '/jeu' : '/'
  if (signedIn) {
    root.querySelector('header').classList.add('signed-in')
    const nexus = make('a', '', 'Mon Nexus')
    nexus.href = '/personnage?onglet=nexus'
    $('portal').after(nexus)
  }
  for (const [tab, label, href] of atlasTabs) {
    if (!signedIn && !['carte', 'mondes', 'voyages'].includes(tab)) continue
    const a = make('a')
    a.id = tab === 'carte' ? 'atlas' : tab
    a.href = href
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    const icon = document.createElementNS(svg.namespaceURI, 'use')
    svg.setAttribute('aria-hidden', 'true')
    icon.setAttribute('href', '#i-' + tab)
    svg.append(icon)
    a.append(svg, !signedIn && tab === 'voyages' ? 'Portes du Ciel' : label)
    $('atlas-nav').append(a)
  }
  $(travel ? 'voyages' : 'atlas').setAttribute('aria-current', 'page')
  if (travel) {
    const panel = $('travel-panel')
    panel.hidden = false
    const caption = make('div')
    caption.append(make('strong', '', origin ? 'Préparer un voyage' : 'Choisir mon premier monde'))
    caption.append(
      origin
        ? make('p', 'departure', '✦ Départ · ' + origin.name + ' · ' + origin.system)
        : make('p', '', 'Où votre histoire commence-t-elle ?'),
    )
    panel.append(caption, make('span', 'legend', 'Monde non desservi'))
    const office = jump('/jeu/voyages', 'Bureau des voyages')
    office.id = 'route-office'
    panel.append(office)
  } else
    $('atlas').onclick = (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return
      event.preventDefault()
      map()
    }
  $('up').onclick = system
  $('systemName').onclick = system
  $('light').onclick = () => {
    light = !light
    settings()
    $('about').close()
    layout()
  }
  function settings() {
    $('light').textContent = light ? 'Quitter le mode léger' : 'Activer le mode léger'
    $('light').setAttribute('aria-pressed', String(light))
    $('pause').hidden = light
  }
  all('.prev').forEach((e) => (e.onclick = () => step(-1)))
  all('.next').forEach((e) => (e.onclick = () => step(1)))
  function showRes(open) {
    $('res').hidden = !open
    $('resources').setAttribute('aria-expanded', open)
    $('resources').textContent = open ? 'Masquer les ressources' : 'Ressources'
  }
  $('resources').onclick = () => showRes($('res').hidden)
  $('picture').onclick = () => {
    const p = $('photo')
    p.querySelector('h2').textContent = body.name
    p.querySelector('img').src = imageSrc(body)
    p.querySelector('img').alt = 'Paysage de ' + body.name
    p.showModal()
  }
  $('help').onclick = () => $('about').showModal()
  all('.close').forEach((b) => (b.onclick = () => b.closest('dialog').close()))
  all('dialog').forEach((d) =>
    d.addEventListener('click', (e) => {
      if (
        e.target === d &&
        !(
          e.clientX >= d.offsetLeft &&
          e.clientX <= d.offsetLeft + d.offsetWidth &&
          e.clientY >= d.offsetTop &&
          e.clientY <= d.offsetTop + d.offsetHeight
        )
      )
        d.close()
    }),
  )
  const norm = (s) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
  function listDest() {
    const q = norm($('query').value.trim()),
      results = $('results')
    results.replaceChildren()
    function add(s, w) {
      const b = btn('', '', () => {
        $('finder').close()
        choose(s, w)
      })
      const status = w && travel ? passage(w) : null
      const kind = status === 'departure' ? 'Départ' : status === 'unserved' ? 'Non desservi' : 'Monde'
      b.append(
        make('span', '', w ? w.name : s.name),
        make('small', '', w ? kind + ' · ' + s.name : 'Système · ' + s.bodies.length + ' mondes'),
      )
      results.append(b)
    }
    for (const s of data.atlas) if (norm(s.name).includes(q)) add(s)
    const worlds = data.atlas
      .flatMap((s) => s.bodies.map((w) => [s, w]))
      .sort((a, b) => a[1].name.localeCompare(b[1].name, 'fr'))
    for (const [s, w] of worlds)
      if ([w.name, w.houseName, w.liegeName].some((name) => name && norm(name).includes(q))) add(s, w)
    if (!results.children.length) results.append(make('p', '', 'Aucun monde connu ne porte ce nom.'))
    results.scrollTop = 0
  }
  $('search').onclick = () => {
    $('query').value = ''
    listDest()
    $('finder').showModal()
    $('query').focus()
  }
  $('query').oninput = listDest
  $('query').onkeydown = (e) => {
    if (e.key === 'Enter') $('results').querySelector('button')?.click()
  }
  const onKey = (e) => {
    if (root.querySelector('dialog[open]')) return
    if (e.key === 'Escape') {
      if (mode === 'world') system()
      else map()
      return
    }

    if (e.key === '/' && !e.ctrlKey) {
      e.preventDefault()
      $('search').click()
    }
    if (mode === 'world' && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault()
      step(e.key === 'ArrowRight' ? 1 : -1)
    }
  }
  function centerChip() {
    let el = ribbon.querySelector('.sel')
    if (el)
      ribbon.scrollLeft +=
        el.getBoundingClientRect().left -
        ribbon.getBoundingClientRect().left -
        ribbon.clientWidth / 2 +
        el.clientWidth / 2
  }
  function arms(world) {
    const src = armsPath(world.holder, world.houseImage, duchies.includes(world.holder))
    if (!src) return make('i', 'monogram', world.houseName.replace(/^maison\s+/i, '').slice(0, 1))
    const shield = new Image()
    shield.src = src
    shield.alt = 'Blason de la ' + houseLabel(world.houseName)
    return shield
  }
  function markFief(button, world) {
    if (!world.holder || !world.houseName) return
    const badge = arms(world)
    badge.classList.add('crest-icon')
    badge.setAttribute('aria-hidden', 'true')
    button.append(badge)
    button.title =
      houseLabel(world.houseName) +
      (world.liegeName ? ' · Maison suzeraine · ' + houseLabel(world.liegeName) : '')
    button.setAttribute('aria-description', button.title)
  }
  function passage(world) {
    if (origin?.id === world.id) return 'departure'
    const options = routes.get(world.id)
    return !options || (origin && !options.length) ? 'unserved' : 'served'
  }
  function markPassage(button, item, sector = false) {
    if (!travel) return
    const status = sector ? (!item.served ? 'unserved' : item.name === origin?.system ? 'departure' : 'served') : passage(item)
    if (status === 'served') return
    button.classList.add(status)
    button.setAttribute('aria-label', item.name)
    const info =
      status === 'departure' ? (sector ? 'Système de départ' : 'Monde de départ') : 'Monde non desservi'
    button.title = [button.title, info].filter(Boolean).join(' · ')
    button.setAttribute('aria-description', button.title)
  }
  function showPassage(world) {
    const panel = $('route-preview')
    panel.replaceChildren()
    panel.hidden = !world
    if (!world) return
    const status = passage(world)
    if (status === 'departure') {
      panel.append(
        make('strong', '', 'Vous êtes ici'),
        make('p', '', 'Choisissez un autre monde pour préparer votre voyage.'),
      )
      return
    }
    if (status === 'unserved') {
      panel.append(
        make('strong', '', 'Monde non desservi'),
        make('p', '', 'Les Passeurs ne proposent aucun passage vers ce monde.'),
      )
      return
    }
    if (origin) {
      const options = routes.get(world.id)
      panel.append(make('strong', '', origin.name + ' → ' + world.name))
      const list = make('ul')
      for (const route of options) {
        const itinerary =
          route.kind === 'local'
            ? 'Trajet local · ' + origin.system
            : 'Portes du Ciel · ' + route.systems.map((s) => s.name).join(' → ')
        const row = make('li')
        row.append(make('span', '', itinerary), make('b', '', route.minutes + ' min · ' + route.fare + ' C'))
        list.append(row)
      }
      panel.append(list, make('p', '', 'Ce trajet transportera votre personnage vers ' + world.name + '. Le devis est gratuit ; les crédits seront réservés à la confirmation du départ au bureau des voyages.'))
    } else {
      panel.append(
        make('strong', '', 'Premier monde · ' + world.name),
        make('p', '', 'Confirmez votre position initiale au bureau des voyages.'),
      )
    }
    // La sélection prépare le formulaire du bureau. Seul celui-ci peut enregistrer le choix.
    const id = encodeURIComponent(world.id)
    const offer = origin
      ? jump('/jeu/voyages?destination=' + id + '#itineraires', 'Préparer le devis')
      : jump('/jeu/voyages?depart=' + id + '#position', 'Choisir ce monde de départ')
    offer.id = 'route-offer'
    offer.classList.add('filled')
    panel.append(offer)
  }
  function chips() {
    ribbon.replaceChildren()
    for (const b of ordering(sys)) {
      const el = btn('chip' + (b === body ? ' sel' : ''), '', () => choose(sys, b))
      const thumb = document.createElement('canvas')
      thumb.width = thumb.height = 105
      globe(thumb.getContext('2d'), b, 52, 52, 37, 0, false)
      el.append(thumb, make('span', '', b.name))
      markFief(el, b)
      markPassage(el, b)
      if (b === body) el.setAttribute('aria-current', 'true')
      ribbon.append(el)
    }
    centerChip()
  }
  const elements = () => (mode === 'galaxy' ? data.atlas.filter((s) => s.traced) : sys.bodies)
  function layout() {
    const w = mode === 'world',
      gal = mode === 'galaxy'
    $('main').className = w ? '' : 'map'
    $('story').hidden = !w
    $('rotate').hidden = !w
    $('rail').hidden = !w
    $('mapTitle').hidden = w
    $('mapBar').hidden = w
    const cr = $('trail')
    cr.replaceChildren()
    if (gal) cr.append(make('span', 'thin', 'Observatoire impérial'))
    else
      cr.append(
        btn('', 'Imperium', map),
        make('i', '', '›'),
        w ? btn('', sys.name, system) : make('span', 'here', sys.name),
      )
    if (w) cr.append(make('i', '', '›'), make('span', 'here', body.name))
    $('untraced').hidden = true
    $('untraced').replaceChildren()
    scene.tabIndex = -1
    $('markers').replaceChildren()
    scene.style.cursor = w ? 'grab' : 'auto'
    if (travel) {
      $('travel-panel').querySelector('.legend').hidden =
        gal || w || !sys.bodies.some((planet) => passage(planet) === 'unserved')
      showPassage(w ? body : null)
    }
    if (w) {
      $('title').textContent = body.name
      $('bio').textContent = body.biome
      $('kicker').textContent = systName(sys)+(sys.served?'':' · Sans passage homologué')
      $('description').textContent = body.text
      const encoded = encodeURIComponent(body.id)
      $('sheet').href = '/atlas/' + encoded
      $('journey').hidden = !signedIn || !voyages || !!travel || !sys.served
      if (!$('journey').hidden) $('journey').href = '/jeu/voyages?vue=atlas&monde=' + encoded
      $('palace').hidden = !signedIn
      if (signedIn) $('palace').href = atlasWarHref(sys.id, body.id)
      const crest = $('crest')
      crest.hidden = !body.holder || !body.houseName
      crest.replaceChildren()
      if (!crest.hidden) {
        crest.href = '/maisons/' + encodeURIComponent(body.holder)
        const names = make('span')
        names.append(make('strong', '', houseLabel(body.houseName)))
        if (body.liegeName)
          names.append(make('small', '', 'Maison suzeraine · ' + houseLabel(body.liegeName)))
        crest.append(arms(body), names)
      }
      $('picture').hidden = !body.landscape
      if (body.landscape) $('surface').src = imageSrc(body)
      else $('surface').removeAttribute('src')
      $('surface').alt = 'Paysage de ' + body.name
      $('res').querySelector('p').textContent = body.resource
      showRes(false)
      $('systemName').textContent = 'Mondes du système · ' + sys.name
      $('count').textContent = fmt(ordering(sys).indexOf(body) + 1) + '   /   ' + fmt(sys.bodies.length)
      chips()
    } else {
      $('mapName').textContent = gal ? 'Les Portes du Ciel' : systName(sys)
      $('subtitle').textContent = gal
        ? 'Suivez les voies des Passeurs et choisissez un système.'
        : !sys.served
          ? 'Les Passeurs n’ont pas encore homologué de voie vers ce système.'
          : travel
          ? 'Touchez un monde pour consulter les passages des Passeurs.'
          : 'Approchez d’un monde pour en découvrir les paysages.'
      const unplaced = data.atlas.filter((s) => !s.traced)
      if (gal && unplaced.length) {
        const registry = $('untraced')
        registry.hidden = false
        registry.append(make('p', 'cap', 'Systèmes sans tracé homologué'))
        for (const s of unplaced) registry.append(btn('', s.name, () => choose(s)))
      }
      const bar = $('mapBar')
      bar.replaceChildren(
        btn('btn', gal ? 'Explorer ' + sys.name : 'Carte impériale', gal ? system : map),
        btn('btn filled', 'Observer ' + body.name, () => choose(sys, body)),
      )
      if (!gal) bar.append(jump('/atlas/systemes/' + encodeURIComponent(sys.id), 'Archives du système'))
      for (const el of elements()) {
        let b = btn('node' + (el === (gal ? sys : body) ? ' chosen' : ''), '', () =>
          gal ? (el === sys ? system() : choose(el)) : choose(sys, el),
        )
        b.append(make('span', '', el.name))
        if (!gal) markFief(b, el)
        markPassage(b, el, gal)
        $('markers').append(b)
      }
    }
    size()
    draw()
  }
  let W = 0,
    H = 0
  const clamp = (n, min, max) => Math.max(min, Math.min(n, max)),
    lerp = (x, y, k) => x + (y - x) * k
  function fit(canvas) {
    let r = canvas.getBoundingClientRect(),
      q = light ? 1 : Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.max(1, Math.round(r.width * q))
    canvas.height = Math.max(1, Math.round(r.height * q))
    canvas.getContext('2d').setTransform(q, 0, 0, q, 0, 0)
    return [r.width, r.height, q]
  }
  function size() {
    ;[W, H] = fit(scene)
  }
  let rng = 3991
  function rand() {
    rng = (Math.imul(1664525, rng) + 1013904223) >>> 0
    return rng / 4294967296
  }
  const stars = Array.from({ length: 1230 }, () => ({
    x: rand(),
    y: rand(),
    z: 1.55 + rand() * 5,
    r: rand() ** 5 * 1.1 + 0.36,
    b: rand() * 0.63 + 0.15,
  }))
  function line(c, x, y, u, v, col, width = 1) {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(u, v)
    c.strokeStyle = col
    c.lineWidth = width
    c.stroke()
  }
  function ring(c, x, y, r, col, w = 1, start = 0, end = TAU) {
    c.beginPath()
    c.arc(x, y, r, start, end)
    c.strokeStyle = col
    c.lineWidth = w
    c.stroke()
  }
  function aura(c, x, y, r, col) {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, col)
    g.addColorStop(1, 'transparent')
    c.fillStyle = g
    c.fillRect(x - r, y - r, r * 2, r * 2)
  }
  function cross(c, x, y, r, color) {
    c.beginPath()
    c.moveTo(x - r, y)
    c.quadraticCurveTo(x, y, x, y - r * 1.35)
    c.quadraticCurveTo(x, y, x + r, y)
    c.quadraticCurveTo(x, y, x, y + r * 1.35)
    c.quadraticCurveTo(x, y, x - r, y)
    c.fillStyle = color
    c.fill()
  }
  function dial(c, x, y, r, theta, astro = false) {
    c.save()
    c.translate(x, y)
    c.rotate(theta)
    ring(c, 0, 0, r, '#e1bd7352', 0.9)
    ring(c, 0, 0, r * 1.036, '#e1bd7340', 0.7)
    for (let i = 0; i < 180; i++) {
      const t = (i * TAU) / 180,
        X = Math.cos(t),
        Y = Math.sin(t),
        a = i % 15 === 0 ? 1.062 : i % 5 === 0 ? 1.04 : 1.018
      line(
        c,
        r * X,
        r * Y,
        r * a * X,
        r * a * Y,
        i % 5 === 0 ? '#f7d593a8' : '#ddc49352',
        i % 5 === 0 ? 1.15 : 0.72,
      )
      if (i % 45 === 0) cross(c, r * 1.082 * X, r * 1.082 * Y, 5, '#ffdea4')
    }
    for (let i = 0; i < 4; i++) {
      const t = (TAU * i) / 4
      ring(c, 0, 0, r * 0.949, '#f1cb895e', 0.9, t + 0.07, t + 0.92)
      ring(c, 0, 0, r * 1.067, '#f1cb8969', 1, t + 0.22, t + 0.66)
      cross(c, r * 0.949 * Math.cos(t + 0.92), r * 0.949 * Math.sin(t + 0.92), 3.7, '#fce2b0')
    }
    if (!astro) {
      c.rotate(-0.43 - theta)
      c.beginPath()
      c.ellipse(0, 0, 1.39 * r, 0.46 * r, 0, 0, TAU)
      c.strokeStyle = '#e7ca8f49'
      c.lineWidth = 0.9
      c.stroke()
      for (const a of [0.22, 3.54]) {
        let u = 1.39 * r * Math.cos(a),
          v = 0.46 * r * Math.sin(a)
        aura(c, u, v, 13, '#ffc976cc')
        cross(c, u, v, 4, '#ffe9b6')
      }
    }
    c.restore()
  }
  const canvasCenter = () => ({ x: W * 0.5, y: H * 0.5 })
  const targetSize = () => Math.min(W * 0.375, (H - 36) * 0.383)
  function anchors(b, gal) {
    if (gal) {
      const vertical = W < 740
      const p = vertical ? b.mob : b.xy,
        xf = vertical ? 400 : 1000,
        yf = vertical ? 550 : 530,
        sw = Math.min(W * 0.98, H * (vertical ? 0.78 : 2.03)),
        sh = Math.min(H * 0.94, sw * (vertical ? 1.42 : 0.59))
      return { x: (p.x / xf - 0.5) * sw, y: (p.y / yf - 0.5) * sh - 12, z: 0, r: Math.min(16, W * 0.025) }
    }
    const sw = Math.min(W * 1.05, H * 1.84),
      sh = Math.min(H * 1.12, sw * 1.24)
    const seed = chartSeed(b.id)
    const z = 0.073 * Math.sin(7.23 * seed)
    const r = clamp(Math.min(sw * 0.027, sh * 0.044), 11, 32) * (0.88 + 0.19 * (Math.sin(seed) + 1))
    return { x: (b.x - 0.5) * sw * (1 + z), y: ((b.y - 0.5) * sh - 10) * (1 + z), z, r }
  }
  function camera(b, world) {
    if (!world) return { x: 0, y: 0, d: 1 }
    const p = anchors(b, false)
    return { x: p.x, y: p.y, d: p.r / targetSize() - p.z }
  }
  function fly(to, s, b) {
    if (to === mode && s === sys && b === body) {
      goTop()
      return
    }
    const oldMode = mode,
      oldSys = sys,
      oldBody = body
    if (mode === 'world' && to === 'world' && s === sys && body !== b && !lite()) {
      mode = to
      sys = s
      body = b
      angle = 0
      flight = { t: performance.now(), len: 1550, from: oldBody, to: b }
      layout()
    } else {
      const changingMap = mode === 'galaxy' || to === 'galaxy' || oldSys !== s
      mode = to
      sys = s
      body = b
      angle = 0
      flight =
        !lite() && !changingMap
          ? {
              t: performance.now(),
              len: 890,
              from: oldMode === 'world' ? oldBody : null,
              to: to === 'world' ? body : null,
            }
          : null
      layout()
      if (changingMap && !lite())
        stage.animate(
          [
            { opacity: 0.18, transform: 'scale(.966)' },
            { opacity: 1, transform: 'scale(1)' },
          ],
          { duration: 480, easing: 'ease-out' },
        )
    }
    if (to === 'world' && !lite())
      $('story').animate(
        [
          { opacity: 0, transform: 'translateY(14px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 470, delay: flight ? 400 : 0, fill: 'backwards' },
      )
    updateURL()
    goTop()
    if (root.activeElement === null) $(mode === 'world' ? 'title' : 'mapName').focus({ preventScroll: true })
  }
  function draw(now = performance.now()) {
    if (!W || !H) return
    const c = ctx,
      gal = mode === 'galaxy',
      close = mode === 'world',
      mid = canvasCenter()
    let cam = camera(body, close),
      alpha = close ? 1 : 0,
      sweep = 0
    if (flight) {
      const u = clamp((now - flight.t) / flight.len, 0, 1),
        k = subMotion(u),
        a = camera(flight.from, !!flight.from),
        b = camera(flight.to, !!flight.to),
        arc = Math.sin(pi * k)
      const both = flight.from && flight.to
      cam = { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), d: lerp(a.d, b.d, k) + arc * (both ? 0.58 : 0) }
      sweep = arc * (both ? 0.085 : 0.04)
      alpha = both ? 1 - Math.min(1, 6 * arc) : flight.from ? 1 - k : k
      if (u === 1) flight = null
    }

    const offsetY = close ? -14 : 0
    c.clearRect(0, 0, W, H)
    c.save()
    if (!light)
      for (const st of stars) {
        const p = 1 / (st.z + cam.d),
          x = (W * st.x - cam.x * p + W * 2) % W,
          y = (H * st.y - cam.y * p + H * 2) % H,
          r = st.r * (0.76 + p)
        c.globalAlpha = st.b
        c.fillStyle = st.r > 1.3 ? '#ffe9bc' : '#cae7ff'
        c.fillRect(x, y, r, r)
        if (st.r > 1.37) {
          aura(c, x, y, 10, '#7fcbff66')
          cross(c, x, y, r * 1.65, '#fff6dc')
        }
      }
    c.restore()
    const project = (b) => {
      const p = anchors(b, gal),
        u = p.x - cam.x,
        v = p.y - cam.y,
        z = cam.d + p.z + (u * sweep) / Math.max(W, 1)
      const scale = 1 / Math.max(0.018, z)
      return { x: mid.x + u * scale, y: mid.y + offsetY + v * scale, r: p.r * scale, z, b }
    }
    const points = elements().map(project)
    if (gal) {
      for (const g of data.gates) {
        let a = points.find((p) => p.b.id === g.a),
          b = points.find((p) => p.b.id === g.b)
        if (!a || !b) continue
        const lit = a.b === sys || b.b === sys
        line(c, a.x, a.y, b.x, b.y, lit ? '#eec676c9' : '#99b3ce80', lit ? 1.6 : 1)
        const x = (a.x + b.x) / 2,
          y = (a.y + b.y) / 2
        c.save()
        c.translate(x, y)
        c.rotate(pi / 4)
        c.fillStyle = '#061322'
        c.strokeStyle = lit ? '#ffe09f' : '#9bb2c4'
        c.fillRect(-3, -3, 6, 6)
        c.strokeRect(-3, -3, 6, 6)
        c.restore()
      }
    } else if (!close && !flight) {
      c.save()
      c.translate(mid.x, mid.y - 10)
      c.scale(1, Math.min(1.24, H / W))
      c.setLineDash([2, 8])
      for (let k = 1; k <= 4; k++) ring(c, 0, 0, k * Math.min(W * 0.112, H * 0.196), '#b2d9ed36', 1)
      c.restore()
    }
    if (alpha > 0.015) {
      c.save()
      c.globalAlpha = alpha
      dial(c, mid.x, mid.y + offsetY, targetSize() * 1.155, -0.22 + angle * 0.062)
      c.restore()
    }
    if (flight && flight.from && flight.to) {
      const u = (now - flight.t) / flight.len
      const p = project(flight.from),
        q = project(flight.to)
      const dx = q.x - p.x,
        dy = q.y - p.y,
        m = Math.hypot(dx, dy)
      if (m > 0) {
        const mx = (p.x + q.x) / 2 + dy * 0.19,
          my = (p.y + q.y) / 2 - dx * 0.19
        const k = clamp((u - 0.22) / 0.56, 0, 1)
        c.save()
        c.globalAlpha = 0.72 * Math.sin(k * pi)
        c.beginPath()
        c.moveTo(p.x, p.y)
        c.quadraticCurveTo(mx, my, q.x, q.y)
        c.strokeStyle = '#eacf91'
        c.lineWidth = 1.2
        c.stroke()
        const x = (1 - k) ** 2 * p.x + 2 * k * (1 - k) * mx + k * k * q.x,
          y = (1 - k) ** 2 * p.y + 2 * k * (1 - k) * my + k * k * q.y
        aura(c, x, y, 23, '#ffc784')
        cross(c, x, y, 7, '#fff1c8')
        c.restore()
      }
    }
    const marks = $('markers')
    marks.style.visibility = flight ? 'hidden' : 'visible'
    for (let i = 0; i < points.length && !close; i++) {
      const p = points[i],
        el = marks.children[i]
      if (!el) continue
      el.style.left = p.x + 'px'
      el.style.top = p.y + 'px'
      el.style.setProperty('--offset', p.r + (gal ? 7 : 4) + 'px')
    }
    for (const p of points.sort((a, b) => b.z - a.z)) {
      const { x, y, r, b } = p
      if (x + r * 1.3 < 0 || y + r * 1.3 < 0 || x - r * 1.3 > W || y - r * 1.3 > H || p.z < 0.015) continue
      if (gal) {
        const active = b === sys
        const tint = active ? '#ffcd70' : '#a7d7ff'
        aura(c, x, y, r * 4, tint + '66')
        aura(c, x, y, r * 1.3, tint)
        cross(c, x, y, r * 0.88, '#fff4d9')
        ring(c, x, y, r + 3, tint + 'a0')
        if (active) ring(c, x, y, r + 8, tint)
      } else {
        if (close && !flight && body !== b) continue
        if (!close && !flight && b === body) ring(c, x, y, r + 4, '#e9c786')
        if (r < 85 || !flight || r > targetSize() * 0.7)
          globe(c, b, x, y, r, body === b ? angle : 0, !light && r > 55)
        else globe(c, b, x, y, r, 0, false)
      }
    }
  }
  let paused = glyph.matches
  function pauseIcon() {
    const msg = paused ? 'Lancer la rotation' : 'Suspendre la rotation'
    $('pause').setAttribute('aria-label', msg)
    $('pause').title = msg
    $('pause')
      .querySelector('path')
      .setAttribute('d', paused ? 'M8 5L19 12 8 19Z' : 'M8 6V18M16 6V18')
  }
  $('pause').onclick = () => {
    paused = !paused
    pauseIcon()
  }
  pauseIcon()
  let last = 0
  function frame(t) {
    if (closed) return
    if (!document.hidden && (flight || (!paused && !light && !drag && mode === 'world' && t - last > 72))) {
      if (!flight && !drag) {
        angle += 0.000034 * Math.min(100, t - last)
        last = t
      }
      draw(t)
    }
    job = requestAnimationFrame(frame)
  }
  scene.onpointerdown = (e) => {
    if (mode !== 'world') return
    flight = null
    drag = { x: e.clientX, angle }
    scene.setPointerCapture(e.pointerId)
    scene.style.cursor = 'grabbing'
  }
  scene.onpointermove = (e) => {
    if (drag) {
      angle = drag.angle + ((e.clientX - drag.x) * 3.1) / targetSize()
      draw()
    }
  }
  scene.onpointerup = scene.onpointercancel = () => {
    drag = null
    scene.style.cursor = mode === 'world' ? 'grab' : 'auto'
  }

  settings()
  layout()
  const resize = () => {
    size()
    draw()
    centerChip()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(stage)
  window.addEventListener('resize', resize)
  document.addEventListener('keydown', onKey)
  job = requestAnimationFrame(frame)
  Promise.all([document.fonts.ready, globe.ready]).then(() => {
    if (!closed) {
      if (mode === 'world') chips()
      resize()
    }
  })
  return () => {
    closed = true
    cancelAnimationFrame(job)
    observer.disconnect()
    window.removeEventListener('resize', resize)
    document.removeEventListener('keydown', onKey)
    root.replaceChildren()
  }
}
