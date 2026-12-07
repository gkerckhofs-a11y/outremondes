'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { dynastyGraph, dynastyLayout, dynastyAge, lifeStatus, NODE_HEIGHT, NODE_WIDTH, type DynastyMember, type DynastyRecord, type DynastyTie } from '../lib/dynasty-tree'
// Client-only illustrations. Do not import the server-oriented shared module here.
const historicHouses = new Set(['aelys', 'kryos', 'ordan', 'sereim', 'valdrenn', 'varkhan'])

function Emblem({ id, name, large = false }: { id: string; name: string; large?: boolean }) {
  return historicHouses.has(id) ? (
    <img
      className={large ? 'emblem emblem-large' : 'emblem'}
      src={'/art/' + id + '.png'}
      alt={'Blason de la Maison ' + name}
    />
  ) : (
    <span className="seal" aria-label={'Maison ' + name}>{name.slice(0, 1)}</span>
  )
}

function Portrait({ id, name }: { id?: string; name: string }) {
  if (!id) return null
  return (
    <img
      className="portrait"
      alt={'Portrait de ' + name}
      src={['duc', 'chevalier', 'emissaires'].includes(id) ? '/art/' + id + '.webp' : '/media/' + id}
    />
  )
}

const normalized = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('fr')
const shortNotice = (s: string) => {
  const clean = s.replace(/\s+/g, ' ').trim()
  return clean.length > 100 ? clean.slice(0, 97).trimEnd() + '…' : clean
}

function relationship(tie: DynastyTie, person: string) {
  const first = tie.a === person
  switch (tie.kind) {
    case 'filiation':
      return first ? 'Enfant' : 'Parent'
    case 'adoption':
      return first ? 'Enfant adopté' : 'Parent adoptif'
    case 'union':
      return 'Union'
    default:
      return 'Fraternité jurée'
  }
}

export function DynastyTree({
  members,
  links,
  focus, mine=false,
}: {
  mine?:boolean
  members: DynastyMember[]
  links: DynastyRecord[]
  focus?: string
}) {
  const graph = useMemo(() => dynastyGraph(members, links), [members, links])
  const layout = useMemo(() => dynastyLayout(graph), [graph])
  const [selectedId, setSelectedId] = useState(focus || layout.people.find((p) => p.generation === 0)?.id || graph.people[0]?.id || '')
  const [zoom, setZoom] = useState(1)
  const [expanded, setExpanded] = useState(false)
  const [query, setQuery] = useState('')
  const [life, setLife] = useState('')
  const filtering=Boolean(query.trim() || life)
  const canvas = useRef<HTMLDivElement>(null)
  const selected = layout.people.find((p) => p.id === selectedId) || layout.people[0]
  const lookup = useMemo(() => new Map(layout.people.map((p) => [p.id, p])), [layout])
  useEffect(() => {
    const initial = lookup.get(focus || layout.people.find((p) => p.generation === 0)?.id || '')
    const port = canvas.current
    if (initial && port) {
      port.scrollLeft = Math.max(0, initial.x + NODE_WIDTH / 2 - port.clientWidth / 2)
      port.scrollTop = Math.max(0, initial.y + NODE_HEIGHT / 2 - port.clientHeight / 2)
    }
  }, [focus, lookup, layout])
  const matches = filtering
    ? layout.people.filter((p) =>
        (!life || lifeStatus(p).kind===life) && normalized(p.name + ' ' + p.houseName).includes(normalized(query.trim())),
      )
    : []
  const selectPerson = (id: string) => {
    setSelectedId(id)
    const p = lookup.get(id)
    const port = canvas.current
    if (p && port)
      port.scrollTo({
        left: Math.max(0, (p.x + NODE_WIDTH / 2) * zoom - port.clientWidth / 2),
        top: Math.max(0, (p.y + NODE_HEIGHT / 2) * zoom - port.clientHeight / 2),
        behavior: 'smooth',
      })
  }
  useEffect(() => {
    if (!expanded) return
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false)
    }
    document.addEventListener('keydown', escape)
    return () => document.removeEventListener('keydown', escape)
  }, [expanded])
  if (!graph.people.length) return <p>Aucune filiation publique attestée pour cette branche.</p>

  const kin = selected
    ? layout.ties
        .filter((tie) => tie.a === selected.id || tie.b === selected.id)
        .map((tie) => ({
          tie,
          other: lookup.get(tie.a === selected.id ? tie.b : tie.a),
          name: relationship(tie, selected.id),
        }))
    : []
  return (
    <section
      className={'dynasty-viewer' + (expanded ? ' dynasty-viewer-expanded' : '')}
      aria-label="Arbre généalogique de la Maison"
    >
      <div className="dynasty-heading">
        <div>
          <p className="dynasty-eyebrow">Archives héraldiques de l’Imperium</p>
          <h4>Arbre de la lignée</h4>
          <p>Les générations se lisent de haut en bas. Sélectionnez un portrait pour consulter sa notice et ses liens.</p>
        </div>
        <button type="button" className="dynasty-action" onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Réduire la vue' : 'Agrandir l’arbre'}
        </button>
      </div>
      <div className="dynasty-tools">
        <label>
          Retrouver un personnage
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nom ou Maison"
            aria-label="Rechercher dans cet arbre"
          />
        </label>
        <label>État de vie<select value={life} onChange={e=>setLife(e.target.value)}><option value="">Tous</option><option value="alive">En vie</option><option value="deceased">Décédé</option><option value="unknown">Non renseigné</option></select></label>
        <div className="dynasty-zoom" aria-label="Zoom de l’arbre">
          <button type="button" onClick={() => setZoom((z) => Math.max(0.65, Math.round((z - 0.15) * 100) / 100))} disabled={zoom <= 0.65} aria-label="Réduire le zoom">−</button>
          <output>{Math.round(zoom * 100)} %</output>
          <button type="button" onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.15) * 100) / 100))} disabled={zoom >= 1.6} aria-label="Augmenter le zoom">+</button>
          <button type="button" onClick={() => setZoom(1)}>100 %</button>
        </div>
      </div>
      {filtering && (
        <div className="dynasty-results" role="status">
          {matches.length ? (
            <>
              <span>{matches.length} résultat{matches.length > 1 ? 's' : ''}</span>
              {matches.slice(0, 8).map((p) => (
                <button type="button" key={p.id} onClick={() => selectPerson(p.id)}>
                  {p.name}
                </button>
              ))}
            </>
          ) : (
            <span>Aucun personnage correspondant dans cet arbre.</span>
          )}
        </div>
      )}
      <div
        className="dynasty-canvas"
        ref={canvas}
        role="region"
        tabIndex={0}
        aria-label="Arbre défilant des générations, du haut vers le bas"
      >
        <div style={{ position: 'relative', width: layout.width * zoom, height: layout.height * zoom }}>
          <div
            className="dynasty-stage"
            style={{
              width: layout.width,
              height: layout.height,
              transform: 'scale(' + zoom + ')',
              transformOrigin: 'top left',
            }}
          >
            <svg
              className="dynasty-lines"
              viewBox={'0 0 ' + layout.width + ' ' + layout.height}
              width={layout.width}
              height={layout.height}
              role="img"
              aria-label="Traits pleins : filiation, pointillés : adoption ou fraternité jurée, dorés : union"
            >
              {layout.ties.map((tie, i) => {
                const a = lookup.get(tie.a), b = lookup.get(tie.b)
                if (!a || !b) return null
                const peer = tie.kind === 'union' || tie.kind === 'fraternité jurée'
                const ax = a.x + NODE_WIDTH / 2, bx = b.x + NODE_WIDTH / 2
                const ay = peer ? a.y + NODE_HEIGHT / 2 : a.y + NODE_HEIGHT
                const by = peer ? b.y + NODE_HEIGHT / 2 : b.y
                const middle = (ay + by) / 2
                return (
                  <path
                    key={tie.a + '-' + tie.b + '-' + tie.kind + '-' + i}
                    className={
                      'dynasty-edge dynasty-edge-' +
                      (tie.kind === 'filiation'
                        ? 'parent'
                        : tie.kind === 'adoption'
                          ? 'adoption'
                          : tie.kind === 'union'
                            ? 'union'
                            : 'serment')
                    }
                    d={peer
                      ? 'M ' + ax + ' ' + ay + ' C ' + (ax + bx) / 2 + ' ' + ay + ', ' + (ax + bx) / 2 + ' ' + by + ', ' + bx + ' ' + by
                      : 'M ' + ax + ' ' + ay + ' C ' + ax + ' ' + middle + ', ' + bx + ' ' + middle + ', ' + bx + ' ' + by}
                  />
                )
              })}
            </svg>
            {layout.people.map((person) => {
              const status = lifeStatus(person)
              return (
                <button
                  key={person.id}
                  type="button"
                  className={
                    'dynasty-node' +
                    (selected?.id === person.id ? ' dynasty-node-selected' : '') +
                    (status.kind === 'deceased' ? ' dynasty-node-deceased' : '') +
                    (filtering && !matches.some((m) => m.id === person.id) ? ' dynasty-node-muted' : '')
                  }
                  style={{ left: person.x, top: person.y, width: NODE_WIDTH, height: NODE_HEIGHT }}
                  onClick={() => selectPerson(person.id)}
                  aria-pressed={selected?.id === person.id}
                  aria-label={
                    'Consulter ' + person.name + ', Maison ' + person.houseName + ', ' + status.label
                  }
                >
                  <span className="dynasty-node-head">
                    <Emblem id={person.house} name={person.houseName} />
                    <span>Maison {person.houseName}</span>
                  </span>
                  <strong>{person.name}</strong>
                  <span className="dynasty-node-years">
                    {person.birth ? 'Naissance : ' + person.birth : 'Naissance : inconnue'}
                    {person.death ? ' · Décès : ' + person.death : ''}
                  </span>
                  <span className={'dynasty-life dynasty-life-' + status.kind}>
                    {status.label}
                  </span>
                  <span className="dynasty-node-quote">
                    {shortNotice(person.biography) || 'Notice biographique à compléter.'}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
      <div className="dynasty-legend" aria-label="Légende des liens de parenté">
        <span><i className="dynasty-legend-parent" /> Filiation</span>
        <span><i className="dynasty-legend-adoption" /> Adoption</span>
        <span><i className="dynasty-legend-union" /> Union</span>
        <span><i className="dynasty-legend-serment" /> Fraternité jurée</span>
        <span>Absence de date ≠ personne vivante</span>
      </div>
      {selected && (
        <aside className="dynasty-biography" aria-label={'Notice de ' + selected.name} aria-live="polite">
          <div className="dynasty-biography-header">
            {selected.portrait ? (
              <Portrait id={selected.portrait} name={selected.name} />
            ) : (
              <Emblem id={selected.house} name={selected.houseName} large />
            )}
            <div>
              <p className="dynasty-eyebrow">Chroniques de Maison</p>
              <h4>{selected.name}</h4>
              <p>Maison {selected.houseName}{selected.lord ? ' · Seigneur de Maison' : ''}</p>
              <span className={'dynasty-life dynasty-life-' + lifeStatus(selected).kind}>{lifeStatus(selected).label}</span>
            </div>
          </div>
          <dl className="dynasty-dates">
            {dynastyAge(selected.birth,selected.death,selected.life)!=null && <div><dt>{selected.death?'Âge au décès':'Âge en 612'}</dt><dd>{dynastyAge(selected.birth,selected.death,selected.life)} ans</dd></div>}
            <div><dt>Naissance (année RP)</dt><dd>{selected.birth || 'Non documentée'}</dd></div>
            <div><dt>Décès (année RP)</dt><dd>{selected.death || 'Non documenté'}</dd></div>
          </dl>
          <p className="dynasty-biography-text">
            {selected.biography || 'Aucune courte biographie publique n’a encore été consignée.'}
          </p>
          <a href={'/personnages/' + selected.id+(mine?'?palais=lignage':'')}>Consulter la fiche complète de {selected.name}</a>
          <h5>Liens et alliances reconnus</h5>
          {kin.length ? (
            <ul className="dynasty-kin-list">
              {kin.map(({ tie, other, name }, i) => (
                <li key={tie.a + tie.b + tie.kind + i}>
                  <span>
                    <b>{name}</b>
                    {' · '}
                    {other ? (
                      <button type="button" onClick={() => selectPerson(other.id)}>{other.name}</button>
                    ) : (
                      'Personnage indisponible'
                    )}
                    {other && other.house !== selected.house ? ' · Maison ' + other.houseName : ''}
                    {tie.branch ? ' · Branche ' + tie.branch : ''}
                  </span>
                  {tie.source && <small>Source : {tie.source}</small>}
                </li>
              ))}
            </ul>
          ) : <p>Aucun lien public reconnu.</p>}
        </aside>
      )}
    </section>
  )
}
