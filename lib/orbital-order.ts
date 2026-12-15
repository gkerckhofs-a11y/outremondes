import { visibleWarSites } from './war-display'
import { one, rows, type Db } from './db'
import { transportNetwork } from './marches'
import { alliedSupport } from './house-assistance'
import { commandRight, warMap } from './war-command'

export type Choice = { id: string; label: string }
export type NavalPlan = {
  action: string
  target?: string
  depot?: string
  carrier?: string
  principal?: string
  side?: string
  retreats?: string[]
  detach?: string[]
}
export type OrbitalOrderSheet = {
  operation?: 'embarquer'
  army: string
  origin: string
  originName?: string
  cycle: number
  revision: number
  priority: number
  initial: NavalPlan
  draft: boolean
  options: {
    action: string
    label: string
    kind?: 'orbite' | 'planète'
    targets: Choice[]
    groups: Choice[]
  }[]
  retreats: Choice[]
  depots: Choice[]
  units: string[]
  passage?: string
}

export async function orbitalOrderSheet(
  db: Db,
  account: string,
  army: string,
  cycle: number,
): Promise<OrbitalOrderSheet | undefined> {
  const { adjacent, orbitId, systems, systemById } = await transportNetwork(db)
  const right = await commandRight(db, account, army, cycle)
  if (!right?.orbital) return
  const origin: string = right.orbit,
    house: string = right.house
  const [sites, control, groups, previous, draft, units, passage] =
    await Promise.all([
      warMap(db, cycle),
      rows(db, 'SELECT system,holder FROM war_orbit_control'),
      rows(
        db,
        `SELECT g.id,g.house,g.orbit,g.place,coalesce(g.display_name,h.name) label,count(u.id)::int size
      FROM war_groups g JOIN houses h ON h.id=g.house JOIN war_units u ON u.army=g.id AND u.retired IS NULL
      WHERE (h.listed OR g.house=$1) AND (g.orbit IS NOT NULL OR g.place IS NOT NULL) GROUP BY g.id,h.name ORDER BY label,g.id`,
        [house],
      ),
      one(
        db,
        'SELECT revision,instructions,priority FROM war_orders WHERE cycle=$1 AND army=$2',
        [cycle, army],
      ),
      one(
        db,
        'SELECT instructions,priority FROM war_order_drafts WHERE cycle=$1 AND army=$2 AND author=$3',
        [cycle, army, account],
      ),
      rows(
        db,
        'SELECT id FROM war_units WHERE army=$1 AND retired IS NULL ORDER BY born,id',
        [army],
      ),
      one(
        db,
        'SELECT destination FROM war_passages WHERE cycle=$1 AND army=$2 AND active',
        [cycle, army],
      ),
    ])
  const neighbours = systems
    .filter((s) => adjacent(origin, s.id))
    .map((s) => ({ id: s.id, label: s.name }))
  const ownership = new Map(control.map((x) => [x.system, x.holder]))
  const friendly = neighbours.filter((s) => ownership.get(s.id) === house)
  const open = (await visibleWarSites(db,sites,house)).filter(s=>!s.protected)
  const local = open.filter((s) => orbitId(s.system) === origin)
  const transports = groups.filter(
    (g) =>
      g.place && g.size <= units.length && local.some((s) => s.id === g.place),
  )
  const supports = (
    await Promise.all(
      groups
        .filter((g) => g.orbit && g.id !== army)
        .map(async (g) =>
          (await alliedSupport(db, cycle, army, house, g.house)) ? g : null,
        ),
    )
  ).filter((g) => g !== null)
  const places = (list: typeof open) =>
    list.map((s) => ({ id: s.id, label: s.name }))
  const options: OrbitalOrderSheet['options'] = [
    { action: 'tenir', label: 'Tenir', targets: [], groups: [] },
    { action: 'défendre', label: 'Défendre', targets: [], groups: [] },
    {
      action: 'naviguer',
      label: 'Naviguer',
      kind: 'orbite',
      targets: friendly,
      groups: [],
    },
    {
      action: 'attaquer',
      label: 'Attaquer une orbite',
      kind: 'orbite',
      targets:
        right.mode === 'Expansion'
          ? neighbours.filter((s) => ownership.get(s.id) !== house)
          : [],
      groups: [],
    },
    {
      action: 'réorganiser',
      label: 'Réorganiser les escadres',
      kind: 'orbite',
      targets: ownership.get(origin) === house ? friendly : [],
      groups: [],
    },
    {
      action: 'soutenir',
      label: 'Soutenir',
      kind: 'orbite',
      targets: supports.length ? neighbours : [],
      groups: supports.map((g) => ({ id: g.id, label: g.label })),
    },
    {
      action: 'transporter',
      label: 'Transporter une légion',
      kind: 'planète',
      targets: transports.length
        ? places(
            open.filter((s) =>
              neighbours.some((x) => x.id === orbitId(s.system)),
            ),
          )
        : [],
      groups: transports.map((g) => ({ id: g.id, label: g.label })),
    },
    {
      action: 'bloquer',
      label: 'Bloquer un fief',
      kind: 'planète',
      targets:
        ownership.get(origin) === house
          ? places(
              local.filter(
                (s) =>
                  s.controller !== house &&
                  (right.mode === 'Expansion' || s.holder === house),
              ),
            )
          : [],
      groups: [],
    },
  ]
  const pending = draft ?? previous
  return {
    army,
    origin, originName:systemById.get(origin)?.name,
    cycle,
    revision: previous?.revision ?? 0,
    priority: pending?.priority ?? 100,
    initial: pending?.instructions ?? { action: 'tenir' },
    draft: !!draft,
    options: options.filter(
      (m) => (!right.loan || !m.kind) && (!m.kind || m.targets.length),
    ),
    retreats: friendly,
    depots: places(
      local.filter((s) => s.holder === house && s.controller === house),
    ),
    units: units.map((u) => u.id),
    passage: passage?.destination,
  }
}

export async function landingOrderSheet(
  db: Db,
  account: string,
  army: string,
  cycle: number,
): Promise<OrbitalOrderSheet | undefined> {
  const { adjacent, orbitId, systemById } = await transportNetwork(db)
  const right = await commandRight(db, account, army, cycle)
  if (!right || right.orbital || right.loan) return
  const [sites, group, previous, draft, count] = await Promise.all([
    warMap(db, cycle),
    one(db, 'SELECT place FROM war_groups WHERE id=$1', [army]),
    one(
      db,
      'SELECT revision,instructions,priority FROM war_orders WHERE cycle=$1 AND army=$2',
      [cycle, army],
    ),
    one(
      db,
      "SELECT instructions,priority FROM war_order_drafts WHERE cycle=$1 AND army=$2 AND author=$3 AND instructions ? 'carrier'",
      [cycle, army, account],
    ),
    one(
      db,
      'SELECT count(*)::int size FROM war_units WHERE army=$1 AND retired IS NULL',
      [army],
    ),
  ])
  const position = sites.find((s) => !s.protected && s.id === group?.place),
    origin = position && orbitId(position.system)
  if (!origin || !position || position.frontier) return
  const carriers = await rows(
    db,
    `SELECT g.id,coalesce(g.display_name,h.name) label
    FROM war_groups g JOIN houses h ON h.id=g.house JOIN war_units u ON u.army=g.id AND u.retired IS NULL
    WHERE g.orbit=$1 AND (h.listed OR g.house=$2) GROUP BY g.id,h.name HAVING count(u.id)>=$3 ORDER BY label,g.id`,
    [origin, right.house, count?.size ?? 1],
  )
  if (!carriers.length) return
  const targets = (await visibleWarSites(db,sites,right.house)).filter(
    (s) => !s.protected && adjacent(origin, orbitId(s.system) ?? ''),
  )
  const places = (list: typeof sites) =>
    list.map((s) => ({ id: s.id, label: s.name }))
  const options: OrbitalOrderSheet['options'] = [
    {
      action: 'marcher',
      label: 'Débarquement ami',
      kind: 'planète',
      targets: places(targets.filter((s) => s.controller === right.house)),
      groups: carriers.map((c) => ({ id: c.id, label: c.label })),
    },
    {
      action: 'attaquer',
      label: 'Débarquement offensif',
      kind: 'planète',
      targets: places(
        targets.filter(
          (s) =>
            s.controller !== right.house &&
            (right.mode === 'Expansion' || s.holder === right.house),
        ),
      ),
      groups: carriers.map((c) => ({ id: c.id, label: c.label })),
    },
  ]
  const choices = options.filter((o) => o.targets.length),
    pending = draft ?? (previous?.instructions.carrier ? previous : undefined)
  return choices.length
    ? {
        operation: 'embarquer',
        army,
        origin, originName:systemById.get(origin)?.name,
        cycle,
        revision: previous?.revision ?? 0,
        priority: pending?.priority ?? 100,
        initial: pending?.instructions ?? { action: choices[0].action },
        draft: !!draft,
        options: choices,
        retreats: places(
          sites.filter(
            (s) =>
              !s.protected &&
              s.system === position.system &&
              s.id !== position.id &&
              s.controller === right.house,
          ),
        ),
        depots: [],
        units: [],
      }
    : undefined
}
