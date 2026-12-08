// Public, recognised relationships only: never feed pending or confidential links to this module.
export type DynastyMember = {
  dyn_ref?: string | null
  id: string
  house: string
  nom: string
  maison?: string | null
  présentation?: string | null
  naissance?: string | null
  décès?: string | null
  vie?: string | null
  portrait?: string | null
  historical?: boolean
  lord?: boolean
}
export type DynastyRecord = {
  a: string
  b: string
  kind: string
  source?: string | null
  branch?: string | null
  union_year?: number | null
  transmitted_name?: string | null
  transmission_reason?: string | null
  nom_a: string
  nom_b: string
  house_a?: string
  house_b?: string
  maison_a?: string
  maison_b?: string
  présentation_a?: string | null
  présentation_b?: string | null
  naissance_a?: string | null
  naissance_b?: string | null
  décès_a?: string | null
  décès_b?: string | null
  vie_a?: string | null
  vie_b?: string | null
  portrait_a?: string | null
  portrait_b?: string | null
  hist_a?: boolean
  hist_b?: boolean
  lord_a?: boolean
  lord_b?: boolean
}
export type DynastyPerson = {
  id: string
  name: string
  house: string
  houseName: string
  biography: string
  birth: string
  death: string
  life: string
  portrait: string
  historical: boolean
  lord: boolean
}
export type DynastyTie = {
  a: string
  b: string
  kind: string
  source: string
  branch: string
  unionYear?: number | null
  transmittedName?: string
  transmissionReason?: string
}
export type DynastyGraph = { people: DynastyPerson[]; ties: DynastyTie[] }
export type PositionedPerson = DynastyPerson & { x: number; y: number; generation: number }

const asText = (value: string | null | undefined) => value?.trim() || ''
export const year = (value: string | null | undefined): string =>
  /^-?\d{1,5}$/.test(asText(value)) ? asText(value) : ''

export function lifeStatus(person: Pick<DynastyPerson, 'life' | 'death'>) {
  if (year(person.death) || person.life === 'décédé')
    return { kind: 'deceased' as const, label: 'Décédé' }
  if (person.life === 'vivant') return { kind: 'alive' as const, label: 'En vie' }
  return { kind: 'unknown' as const, label: 'Statut non renseigné' }
}

export function dynastyAge(birth?:string|null,death?:string|null,life?:string|null) {
  const born=year(birth)
  const end=year(death) || (life==='vivant'?'612':'')
  return born && end && Number(end)>=Number(born)?Number(end)-Number(born):null
}
export function isParentage(tie: Pick<DynastyTie,'kind'>) {
  return tie.kind==='filiation' || tie.kind==='adoption'
}

export function unionYear(tie: DynastyTie) {
  if(tie.kind!=='union')return null
  if(tie.unionYear!=null)return tie.unionYear
  if(tie.branch!=="Dynasties de l’an 612")return null
  const parsed=/ · an (-?\d{1,5})$/u.exec(tie.source)
  return parsed ? Number(parsed[1]) : null
}

export function familyUnits(graph: DynastyGraph) {
  const people=new Map(graph.people.map(person=>[person.id,person]))
  const byParent=new Map<string,DynastyTie[]>()
  const parentsByChild=new Map<string,Set<string>>()
  const used=new Set<DynastyTie>()
  for(const tie of graph.ties.filter(isParentage)) {
    if(!people.has(tie.a)||!people.has(tie.b)||tie.a===tie.b)continue
    byParent.set(tie.a,[...(byParent.get(tie.a) || []),tie])
    const parents=parentsByChild.get(tie.b) || new Set<string>()
    parents.add(tie.a)
    parentsByChild.set(tie.b,parents)
  }
  const compareBirth=(a:{child:string},b:{child:string})=>{
    const first=people.get(a.child)!,second=people.get(b.child)!
    return (first.birth?Number(first.birth):Infinity)-(second.birth?Number(second.birth):Infinity) ||
      first.name.localeCompare(second.name,'fr')
  }
  const unions=graph.ties.filter(tie=>tie.kind==='union' && tie.a!==tie.b && people.has(tie.a) && people.has(tie.b))
    .map(tie=>{
      const other=new Map((byParent.get(tie.b)||[]).map(record=>[record.b,record]))
      const children=(byParent.get(tie.a)||[]).flatMap(record=>{
        const counterpart=other.get(record.b)
        if(!counterpart)return []
        used.add(record)
        used.add(counterpart)
        return [{child:record.b,adoption:record.kind==='adoption'||counterpart.kind==='adoption'}]
      }).sort(compareBirth)
      return {tie,children}
    })
  const individuals=[...byParent.entries()].flatMap(([parent,records])=>{
    const children=records.filter(record=>!used.has(record)).map(record=>({
      child:record.b,adoption:record.kind==='adoption',singleParent:parentsByChild.get(record.b)?.size===1,
    })).sort(compareBirth)
    return children.length ? [{parent,children}] : []
  })
  return {unions,individuals,used}
}

// Keep the same public record for a person even when an alliance crosses two Houses.
export function dynastyGraph(members: DynastyMember[], links: DynastyRecord[]): DynastyGraph {
  const people = new Map<string, DynastyPerson>()
  const add = (person: DynastyPerson) => {
    const previous = people.get(person.id)
    if (!previous) people.set(person.id, person)
    else
      people.set(person.id, {
        ...previous,
        ...Object.fromEntries(
          Object.entries(person).filter(([, value]) => value !== '' && value !== null && value !== undefined),
        ),
      })
  }
  for (const member of members)
    add({
      id: member.id,
      name: member.nom,
      house: member.house,
      houseName: member.maison || member.house,
      biography: asText(member.présentation),
      birth: year(member.naissance),
      death: year(member.décès),
      life: asText(member.vie),
      portrait: asText(member.portrait),
      historical: !!member.historical,
      lord: !!member.lord,
    })
  for (const link of links)
    for (const side of ['a', 'b'] as const) {
      const field = <T>(key: string) => (link as unknown as Record<string, T>)[key]
      add({
        id: link[side],
        name: link[('nom_' + side) as 'nom_a' | 'nom_b'],
        house: field<string>('house_' + side) || '',
        houseName: field<string>('maison_' + side) || '',
        biography: asText(field<string>('présentation_' + side)),
        birth: year(field<string>('naissance_' + side)),
        death: year(field<string>('décès_' + side)),
        life: asText(field<string>('vie_' + side)),
        portrait: asText(field<string>('portrait_' + side)),
        historical: !!field<boolean>('hist_' + side),
        lord: !!field<boolean>('lord_' + side),
      })
    }
  return {
    people: [...people.values()].map((p) => ({ ...p, houseName: p.houseName || p.house })),
    ties: links.map((x) => ({
      a: x.a,
      b: x.b,
      kind: x.kind,
      source: asText(x.source),
      branch: asText(x.branch),
      unionYear: x.union_year,
      transmittedName: asText(x.transmitted_name),
      transmissionReason: asText(x.transmission_reason),
    })),
  }
}

export const NODE_WIDTH = 206
export const NODE_HEIGHT = 178
const HORIZONTAL_GAP = 38
const VERTICAL_GAP = 108

// A layered layout: generations flow downwards; a person is never duplicated
// when both parents are recognised. Cross-House unions stay visible.
export function dynastyLayout(graph: DynastyGraph): {
  people: PositionedPerson[]
  ties: DynastyTie[]
  width: number
  height: number
  requiresBranches: boolean
} {
  const ids = new Set(graph.people.map((p) => p.id))
  const ties = graph.ties.filter((link) => ids.has(link.a) && ids.has(link.b) && link.a !== link.b)
  const parentage = ties.filter(isParentage)
  const unions=ties.filter(tie=>tie.kind==='union')
  const anchor=new Map(graph.people.map(person=>[person.id,person.id]))
  const partners=new Set<string>()
  let requiresBranches=false
  for (const tie of unions) {
    if(partners.has(tie.a)||partners.has(tie.b))requiresBranches=true
    partners.add(tie.a)
    partners.add(tie.b)
  }
  if(!requiresBranches)for(const tie of unions)anchor.set(tie.b,tie.a)
  const parentLevels=(shareAnchors:boolean)=>{
    const at=(id:string)=>shareAnchors?anchor.get(id)!:id
    const levels=new Map(graph.people.map(person=>[at(person.id),0]))
    for(let i=0;i<graph.people.length;i++){
      let changed=false
      for(const tie of parentage){
        const parent=at(tie.a),child=at(tie.b)
        if(parent===child)return null
        const height=levels.get(parent)!+1
        if(height>levels.get(child)!){levels.set(child,height);changed=true}
      }
      if(!changed)return new Map(graph.people.map(person=>[person.id,levels.get(at(person.id))!]))
    }
    return graph.people.length?null:new Map<string,number>()
  }
  const joined=requiresBranches?null:parentLevels(true)
  if(!joined)requiresBranches=true
  const generation=joined ?? parentLevels(false) ?? new Map(graph.people.map(person=>[person.id,0]))
  const generations = new Map<number, DynastyPerson[]>()
  for (const person of graph.people) {
    const level = generation.get(person.id) || 0
    generations.set(level, [...(generations.get(level) || []), person])
  }
  const rows = [...generations.entries()].sort((a, b) => a[0] - b[0])
  const indexInRow = new Map<string, number>()
  // Align siblings through their parents, and keep known partners adjacent.
  for (const [, people] of rows) {
    const score = (person: DynastyPerson) => {
      const parents = parentage
        .filter((link) => link.b === person.id)
        .map((link) => indexInRow.get(link.a))
        .filter((n): n is number => n !== undefined)
      return parents.length ? parents.reduce((a, b) => a + b, 0) / parents.length : Number.MAX_SAFE_INTEGER
    }
    people.sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name, 'fr'))
    // Group same-generation partners without changing generational membership.
    const claimed = new Set<string>()
    const paired: DynastyPerson[] = []
    for (const person of people) {
      if (claimed.has(person.id)) continue
      paired.push(person)
      claimed.add(person.id)
      const partner = ties
        .filter((link) => link.kind === 'union' && (link.a === person.id || link.b === person.id))
        .map((link) => people.find((p) => p.id === (link.a === person.id ? link.b : link.a)))
        .find((p) => p && !claimed.has(p.id))
      if (partner) {
        paired.push(partner)
        claimed.add(partner.id)
      }
    }
    people.splice(0, people.length, ...paired)
    people.forEach((p, index) => indexInRow.set(p.id, index))
  }
  const maxColumns = Math.max(1, ...rows.map(([, p]) => p.length))
  const width = Math.max(660, maxColumns * NODE_WIDTH + (maxColumns - 1) * HORIZONTAL_GAP + 64)
  const height = Math.max(270, (rows.at(-1)?.[0] || 0) * (NODE_HEIGHT + VERTICAL_GAP) + NODE_HEIGHT + 72)
  const people = rows.flatMap(([level, row]) => {
    const rowWidth = row.length * NODE_WIDTH + (row.length - 1) * HORIZONTAL_GAP
    const left = (width - rowWidth) / 2
    return row.map((person, i) => ({
      ...person,
      x: left + i * (NODE_WIDTH + HORIZONTAL_GAP),
      y: level * (NODE_HEIGHT + VERTICAL_GAP) + 35,
      generation: level,
    }))
  })
  return { people, ties, width, height, requiresBranches }
}
