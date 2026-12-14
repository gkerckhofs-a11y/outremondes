import assert from 'node:assert/strict'
import { test } from 'node:test'
import { campaignExercise, exerciseLegion } from '../lib/campaign-exercise'
import type { CampaignChapter, PublicPlace } from '../lib/campaign-replay'
import { consequence, followFormation, publishedTracks } from '../lib/war-replay-3d'

test('Le théâtre suit les issues publiées, les replis et les dissolutions sans résoudre un second combat', () => {
  const chapters = campaignExercise()
  const tracks = chapters.map((c) => followFormation(publishedTracks(c), exerciseLegion))
  assert.deepEqual(
    tracks.map((g) => g[0].verdict),
    ['victoire', 'statu quo', 'défaite'],
  )
  assert.deepEqual(
    tracks.map((g) => g[0].destination?.name),
    ['Ronce', 'Ronce', 'Ilyne'],
  )
  assert.equal(tracks[0].length, 2)
  assert.equal(consequence(tracks[0][1]), 'Formation dissoute')
  assert.equal(consequence(tracks[2][0]), 'Repli · Ilyne')
  assert.equal(tracks[0][1].house.shield, '/art/ordan.png')
  assert.equal(tracks[0][0].house.shield, '/art/valdrenn.png')
  assert.equal(chapters[0].end.find((p) => p.id === 'ronce')?.holder?.id, 'ordan')
  assert.equal(chapters[0].end.find((p) => p.id === 'ronce')?.controller?.id, 'valdrenn')
})

test('Un rapport sans site ne permet jamais d’attribuer un autre adversaire', () => {
  const chapter = campaignExercise()[0]
  chapter.dispatches = chapter.dispatches.map((d) => ({ ...d, site: null }))
  const tracks = followFormation(publishedTracks(chapter), exerciseLegion)
  assert.equal(tracks.length, 1)
  assert.equal(tracks[0].site, null)
  assert.equal(tracks[0].verdict, 'victoire')
})

test('Les anciens rapports orbitaux restent sans effectif, sans blason ni commandant inventé', () => {
  const area = (id: string, station: string | null): PublicPlace => ({
    id: 'orbite/' + id,
    name: 'Orbite de ' + id,
    system: id,
    orbital: true,
    art: false,
    holder: null,
    controller: null,
    fort: null,
    blockade: null,
    force: station
      ? {
          id: station,
          name: 'Flottille',
          house: { id: station, name: station, shield: null },
          commander: null,
        }
      : null,
  })
  const chapter: CampaignChapter = {
    cycle: 9,
    partial: true,
    start: [area('meros', 'a'), area('solance', 'b'), area('halys', null)],
    end: [area('meros', null), area('solance', 'a'), area('halys', 'b')],
    dispatches: [
      {
        army: 'a',
        origin: 'orbite/meros',
        destination: 'orbite/solance',
        site: 'orbite/solance',
        retreat: false,
        verdict: 'victoire',
      },
      {
        army: 'b',
        origin: 'orbite/solance',
        destination: 'orbite/halys',
        site: 'orbite/solance',
        retreat: true,
        verdict: 'défaite',
      },
    ],
  }
  const tracks = followFormation(publishedTracks(chapter), 'b')
  assert.equal(tracks.length, 2)
  assert.equal(tracks[0].origin.orbital, true)
  assert.equal(tracks[0].commander, null)
  assert.equal(tracks[0].house.shield, null)
  assert.equal(consequence(tracks[0]), 'Repli · Orbite de halys')
  assert.equal(tracks[1].verdict, 'victoire')
  assert.doesNotMatch(JSON.stringify(tracks), /squadrons|strength|force|effectif|controller|holder/)
})

test('Les sites retirés et les formations masquées ne produisent aucune trajectoire', () => {
  const c = campaignExercise()[0]
  const hidden = { ...c, end: c.end.filter((p) => p.id !== 'ronce') }
  assert.ok(!publishedTracks(hidden).some((t) => t.army === exerciseLegion))
  const unknown = { ...c, start: c.start.map((p) => ({ ...p, force: null })) }
  assert.deepEqual(publishedTracks(unknown), [])
  assert.deepEqual(followFormation([], exerciseLegion), [])
})
