import type { CampaignChapter, PublicPlace } from './campaign-replay'

// The replay consumes the same filtered snapshots as the archives. Never infer an
// opposing force from a site's controller or pair two battles with unknown sites.
const place = (p: PublicPlace) => ({ id: p.id, name: p.name, orbital: p.orbital, system: p.system })
export function publishedTracks(chapter: CampaignChapter) {
  const starts = new Map(chapter.start.map((p) => [p.id, p]))
  const ends = new Map(chapter.end.map((p) => [p.id, p]))
  return chapter.dispatches.flatMap((d) => {
    const origin = starts.get(d.origin),
      force = origin?.force
    const site = d.site ? starts.get(d.site) : undefined
    const destination = d.destination ? ends.get(d.destination) : undefined
    if (!origin || !force || force.id !== d.army) return []
    if (d.site !== null && (!site || !ends.has(site.id) || site.orbital !== origin.orbital)) return []
    if (d.destination !== null && (!destination || destination.orbital !== origin.orbital)) return []
    const { id, name, shield } = force.house
    return [
      {
        army: d.army,
        name: force.name,
        house: { id, name, shield },
        commander: force.commander,
        origin: place(origin),
        site: site ? place(site) : null,
        destination: destination ? place(destination) : null,
        retreat: d.retreat,
        verdict: d.verdict,
      },
    ]
  })
}

export type WarTrack = ReturnType<typeof publishedTracks>[number]

export function followFormation(tracks: WarTrack[], id: string) {
  const focus = tracks.find((t) => t.army === id) ?? tracks.find((t) => t.verdict) ?? tracks[0]
  if (!focus) return []
  if (!focus.site) return [focus]
  const others = tracks.filter((t) => t.army !== focus.army && t.site?.id === focus.site?.id)
  return [focus, ...others]
}

export function consequence(t: WarTrack) {
  if (!t.destination) return 'Formation dissoute'
  if (t.retreat) return 'Repli · ' + t.destination.name
  return (t.origin.id === t.destination.id ? 'En station · ' : 'Arrivée · ') + t.destination.name
}
