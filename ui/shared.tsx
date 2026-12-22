import { PasswordField } from './password-field'
import { EditorialCover } from './editorial-art'
import type { EditorialArt } from '../lib/editorial-art'
import { rankLabel } from '../lib/identity'
import type { CSSProperties, ReactNode } from 'react'
import type { Room } from '../lib/court'
import { catalogue } from '../lib/catalogue'
export const homePath = '/accueil'
export type Search = Record<string, string>
export type R = Record<string, any>
const workActions=new Set([
  'profession','acte-intendance','créance','avis-passage','cérémonial','étiquette',
  'recherche-lignages','rumeurs','renseignement','ateliers','santé','exploration','exploration-site',
  'lettre-credit','comptoir','contrat-maisons','convoi',
])
export function Form({
  action,
  back,
  values = {},
  children,
  multipart = false,
  className = '',
}: {
  action: string
  back: string
  values?: Record<string, string | number>
  children: ReactNode
  multipart?: boolean
  className?: string
}) {
  const work=workActions.has(action)&&!back.startsWith('/regie')
  return (
    <form
      className={'form ' + className+(work?' work-form':'')}
      action={'/action/' + encodeURIComponent(action)}
      method="post"
      encType={multipart ? 'multipart/form-data' : undefined}
    >
      <input type="hidden" name="retour" value={back} />
      {Object.entries(values).map(([k, v]) => (
        <input type="hidden" key={k} name={k} value={v} />
      ))}
      {children}
      {work&&<span className="work-status" role="status"/>}
    </form>
  )
}
export function Input({
  name,
  label,
  type = 'text',
  value = '',
  required = false,
  max,
  auto,
  placeholder,
}: {
  name: string
  label: string
  type?: string
  value?: string
  required?: boolean
  max?: number
  auto?: string
  placeholder?: string
}) {
  if (type === "password") return <PasswordField label={label} name={name} defaultValue={value} required={required} maxLength={max} autoComplete={auto} placeholder={placeholder} />
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        maxLength={max}
        autoComplete={auto}
        placeholder={placeholder}
      />
    </label>
  )
}
export function Area({
  name,
  label,
  value = '',
  required = false,
  rows = 3,
  max,
}: {
  name: string
  label: string
  value?: string
  required?: boolean
  rows?: number
  max?: number
}) {
  return (
    <label>
      {label}
      <textarea name={name} defaultValue={value} required={required} rows={rows} maxLength={max} />
    </label>
  )
}
export function Select({
  name,
  label,
  items,
  value = '',
  required = false,
  empty = 'Choisir…',
}: {
  name: string
  label: string
  items: (string | [string, string])[]
  value?: string
  required?: boolean
  empty?: string | null
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={value} required={required}>
        {empty !== null && <option value="">{empty}</option>}
        {items.map((x) => {
          const [v, l] = typeof x === 'string' ? [x, x] : x
          return (
            <option key={v} value={v}>
              {l}
            </option>
          )
        })}
      </select>
    </label>
  )
}
export function Btn({
  children,
  choice,
  quiet = false,
}: {
  children: ReactNode
  choice?: string
  quiet?: boolean
}) {
  return (
    <button
      className={quiet ? 'button secondary' : 'button'}
      type="submit"
      name={choice ? 'choix' : undefined}
      value={choice}
    >
      {children}
    </button>
  )
}
export function LinkBtn({
  href,
  children,
  quiet = false,
}: {
  href: string
  children: ReactNode
  quiet?: boolean
}) {
  return (
    <a className={'button ' + (quiet ? 'secondary' : '')} href={href}>
      {children}
      <span aria-hidden="true" className="link-arrow" />
    </a>
  )
}
export function Page({
  title, kicker, intro, room, cover, children, hideBanner = false, badge,
}: {
  title: string
  kicker?: string
  intro?: ReactNode
  room?: Room
  cover?: EditorialArt
  children?: ReactNode
  badge?: ReactNode
  /** A section navigation already supplies the visible banner. Keep the semantic H1. */
  hideBanner?: boolean
}) {
  const theme = room ? { '--cloth': room.field, '--trim': room.trim } as CSSProperties : undefined
  return (
    <main id="contenu" className={'wrap page' + (room ? ' room-page' : '') + (hideBanner ? ' page-without-banner' : '')} style={theme}>
      {hideBanner ? <h1 className="page-accessible-heading">{title}</h1> : <header className={'page-head page-head-compact' + (room ? ' salon-head' : ' folio-head')}>
        {room?.art && <img className="salon-art" src={room.art} alt="" decoding="async" />}
        {room?.arms && <div className="salon-arms"><Emblem {...room.arms} large /></div>}
        <div className="page-heading">
          {badge}
          {kicker && <p className="eyebrow">{kicker}</p>}
          <h1>{title}</h1>
          {intro && <p className="intro">{intro}</p>}
        </div>
      </header>}
      {cover && <EditorialCover art={cover}/>}
      {children}
    </main>
  )
}
export function Panel({ title, children, id }: { title?: string; children: ReactNode; id?: string }) {
  return (
    <section className="panel" id={id}>
      {title && <h2>{title}</h2>}
      {children}
    </section>
  )
}
export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>
}
export function Emblem({
  id,
  name,
  image,
  large = false,
  loading,
}: {
  id: string
  name: string
  image?: string
  large?: boolean
  loading?: "lazy"
}) {
  const official = catalogue.houses.find((h) => h.id === id)
  const src = official ? '/art/' + id + '.png' : image ? '/media/' + image : undefined
  return src ? (
    <img
      className={large ? 'emblem emblem-large' : 'emblem'}
      src={src}
      loading={loading}
      alt={official ? 'Blason de ' + name + ' · ' + official.emblem : 'Blason de ' + name}
    />
  ) : (
    <span className="seal" aria-label={name}>
      {name.slice(0, 1)}
    </span>
  )
}
export function Portrait({ id, name }: { id?: string; name: string }) {
  return id ? (
    <img
      className="portrait"
      alt={'Portrait de ' + name}
      src={
        ['duc', 'chevalier', 'emissaires'].includes(id) ? '/art/' + id + '.webp' : '/media/' + id
      }
    />
  ) : null
}
export function FamilyList({ items }: { items: R[] }) {
  if (!items.length) return <Empty>Aucun lien reconnu à afficher.</Empty>
  const nodes = new Map<
      string,
      { name: string; lord: boolean; address?: string; historical: boolean }
    >(),
    children = new Map<string, R[]>(),
    hasParent = new Set<string>(),
    peers = new Map<string, { id: string; kind: string }[]>()
  for (const link of items) {
    nodes.set(link.a, {
      name: link.nom_a,
      lord: link.lord_a,
      address: link.address_a,
      historical: link.hist_a,
    })
    nodes.set(link.b, {
      name: link.nom_b,
      lord: link.lord_b,
      address: link.address_b,
      historical: link.hist_b,
    })
    if (link.kind === 'filiation' || link.kind === 'adoption') {
      children.set(link.a, [...(children.get(link.a) || []), link])
      hasParent.add(link.b)
    } else {
      peers.set(link.a, [...(peers.get(link.a) || []), { id: link.b, kind: link.kind }])
      peers.set(link.b, [...(peers.get(link.b) || []), { id: link.a, kind: link.kind }])
    }
  }
  const roots = [...nodes.keys()].filter((id) => !hasParent.has(id)),
    visited = new Set<string>()
  function renderBranch(id: string, relation?: string, branch?: string): ReactNode {
    const node = nodes.get(id)!
    const branches = visited.has(id) ? [] : children.get(id) || []
    visited.add(id)
    return (
      <li key={id}>
        {relation && <small>{relation === 'adoption' ? 'Enfant adopté' : 'Enfant'}</small>}
        <a href={'/personnages/' + id}>{node.name}</a>
        {node.lord && <small>{rankLabel('LORD', node.address)}</small>}
        {branch && <small>Branche {branch}</small>}
        {node.historical && <small>Historique</small>}
        {peers.get(id)?.map((peer) => (
          <span className="family-peer" key={peer.id + peer.kind}>
            {peer.kind === 'union' ? 'Union avec' : peer.kind === 'concubinage' ? 'Concubinage avec' : 'Fraternité jurée avec'}{' '}
            <a href={'/personnages/' + peer.id}>{nodes.get(peer.id)?.name}</a>
          </span>
        ))}
        {branches.length > 0 && <ul>{branches.map((l) => renderBranch(l.b, l.kind, l.branch))}</ul>}
      </li>
    )
  }
  return (
    <>
      <ul className="family-tree" aria-label="Branches du lignage">
        {roots.map((id) => renderBranch(id))}
      </ul>
      <details className="record">
        <summary>Lire tous les liens reconnus</summary>
        <ul className="lineage">
          {items.map((x) => (
            <li key={x.a + x.b + x.kind}>
              <a href={'/personnages/' + x.a}>{x.nom_a}</a>
              <span>
                {x.kind === 'filiation'
                  ? 'parent de'
                  : x.kind === 'adoption'
                    ? 'parent adoptif de'
                    : x.kind === 'union'
                      ? 'en union avec'
                      : x.kind === 'concubinage'
                        ? 'en concubinage avec'
                        : 'fraternité jurée avec'}
              </span>
              <a href={'/personnages/' + x.b}>{x.nom_b}</a>
              {x.source && <small>{x.source}</small>}
            </li>
          ))}
        </ul>
      </details>
    </>
  )
}
export function Listing({ items }: { items: { href: string; title: string; detail?: string }[] }) {
  return (
    <div className="listing">
      {items.map((x) => (
        <a key={x.href} href={x.href}>
          <span>
            {x.title}
            {x.detail && <small>{x.detail}</small>}
          </span>
          <b aria-hidden="true" className="link-arrow" />
        </a>
      ))}
    </div>
  )
}
