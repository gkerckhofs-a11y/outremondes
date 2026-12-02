import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {
  cellsFor,
  composeShield,
  contrast,
  defaultArms,
  editFigure,
  figurePalette,
  partitions,
  prepareArrangement,
  shields,
  studioArms,
  tinctures,
  validArms,
  type Arms,
} from '../lib/armorial'
import { counterchanged, fitFigure, layoutChoices, type Cell } from '../lib/armorial-layout'
import { drawingsFor, shieldSvg } from '../lib/armorial-server'
import { families, searchFigures } from '../lib/figures'

const base = studioArms({ ...defaultArms, charge: 'Griffon' })

test('Les treize figures ducales conservent leurs détails et leurs émaux dans les deux positions', async () => {
  const ducal = families['Héritage ducal']
  assert.equal(ducal.length, 13)
  assert.ok(searchFigures('Sereim clés').includes('Deux clefs croisées'))
  assert.ok(searchFigures('roue 6 rayons').includes('Roue à six rayons'))
  for (const [i, charge] of ducal.entries()) {
    const companion = ducal[(i + 1) % ducal.length]
    const design = {
      ...base,
      charge,
      partition: 'Parti',
      field: 'Azur',
      second: 'Argent',
      studio: {
        ...base.studio,
        companion,
        companionColor: 'Pourpre',
        companionOrientation: 'Contournée' as const,
      },
    }
    assert.ok(validArms(design))
    const drawings = drawingsFor(design)
    for (const name of [charge, companion]) {
      assert.ok(drawings[name].outline && drawings[name].ink && drawings[name].shade, name)
    }
    const svg = shieldSvg(design)
    assert.doesNotMatch(svg, /<image|\/art\//)
    assert.equal((svg.match(/fill="currentColor"/g) || []).length, 4)
    const raster = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer()
    for (const which of ['Or', 'Pourpre']) {
      const tone = Buffer.from(tinctures[which].slice(1) + 'ff', 'hex')
      assert.ok(raster.includes(tone), which + ' · ' + charge)
    }
  }
})
const counts: Record<string, number> = {
  Uni: 1,
  Parti: 2,
  Coupé: 2,
  Tranché: 2,
  Taillé: 2,
  Chevron: 3,
  Écartelé: 4,
}

function scalesOf(a: Arms) {
  return [...shieldSvg(a).matchAll(/<use\b[^>]*?scale\([-\d.]+ ([\d.]+)\)/g)].map((m) =>
    Number(m[1]),
  )
}

test('À taille liée, chaque répétition occupe la même place sur les quatre formes d’écu', () => {
  for (const shape of Object.keys(shields))
    for (const partition of Object.keys(partitions))
      for (const layout of layoutChoices(partition)) {
        const a = {
          ...base,
          shape,
          partition,
          studio: { ...base.studio, layout, distribution: 'Même figure' as const },
        }
        const scales = scalesOf(a)
        assert.equal(scales.length, cellsFor(a).length)
        assert.ok(scales[0] > 0)
        assert.equal(new Set(scales).size, 1, `${shape}, ${partition}, ${layout}`)
      }

  const pair = { ...base, partition: 'Tranché', studio: { ...base.studio, companion: base.charge } }
  const [normal] = scalesOf(pair)
  let a = editFigure(pair, 0, { size: 'Grande' })
  const [large, secondary] = scalesOf(a)
  assert.ok(large > normal)
  assert.equal(secondary, large)
  a = editFigure(a, 1, { color: 'Argent', orientation: 'Contournée' })
  assert.deepEqual(scalesOf(a), [large, large])
  a = editFigure(a, 1, { size: 'Petite' })
  assert.equal(a.studio.linkedSizes, false)
  const independent = scalesOf(a)
  assert.ok(independent[0] > independent[1])
  const changed = editFigure(a, 0, { size: 'Moyenne' })
  assert.equal(scalesOf(changed)[1], independent[1])
  const { linkedSizes: _linkedSizes, ...oldStudio } = changed.studio
  const old = { ...changed, studio: oldStudio }
  assert.ok(validArms(old))
  assert.equal(shieldSvg(old), shieldSvg(changed))
  const relinked = { ...old, studio: { ...old.studio, linkedSizes: true } }
  assert.ok(validArms(relinked))
  assert.deepEqual(scalesOf(JSON.parse(JSON.stringify(relinked))), [normal, normal])
  assert.equal(validArms({ ...old, studio: { ...oldStudio, linkedSizes: 'oui' } }), false)
})

test('La gravure large et la gravure fine ont la même envergure visible, seules les deux premières tailles sont liées', async () => {
  const a = prepareArrangement({
    ...base,
    charge: 'Monde annelé',
    partition: 'Écartelé',
    studio: { ...base.studio, companion: 'Épée', distribution: 'Chaque emplacement' },
  })
  const independent = { ...a, studio: { ...a.studio, linkedSizes: false } }
  assert.deepEqual(scalesOf(a).slice(2), scalesOf(independent).slice(2))
  const pair = {
    ...a,
    partition: 'Taillé',
    studio: { ...a.studio, distribution: 'Par champ' as const },
  }
  const svg = shieldSvg(pair)
  const defs = svg.match(/<defs>.*?<\/defs>/)![0]
  const spans = await Promise.all(
    svg.match(/<use\b[^>]+\/>/g)!.map(async (mark) => {
      const isolated = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="720" height="804" viewBox="0 0 120 134">${defs}${mark}</svg>`
      const { info } = await sharp(Buffer.from(isolated))
        .trim({ threshold: 1 })
        .png()
        .toBuffer({ resolveWithObject: true })
      return Math.max(info.width, info.height)
    }),
  )
  assert.equal(spans.length, 2)
  assert.ok(spans[0] > 80)
  assert.ok(Math.abs(spans[0] - spans[1]) <= 3, `Envergures en pixels : ${spans}`)
})

test('Placement automatique · les gravures restent entièrement dans leur champ au format maximal', async () => {
  const rgb = (name: string) => Buffer.from(tinctures[name].slice(1), 'hex')
  const primary = rgb('Or'),
    secondary = rgb('Argent')
  for (const shape of Object.keys(shields))
    for (const partition of Object.keys(partitions)) {
      const a = {
        ...base,
        shape,
        partition,
        studio: {
          ...base.studio,
          companion: 'Monde annelé',
          companionColor: 'Argent',
          size: 'Grande' as const,
        },
      }
      const svg = shieldSvg(a),
        uses = svg.match(/<use\b[^>]+\/>/g)!,
        defs = svg.match(/<defs>.*?<\/defs>/)![0]
      assert.equal(uses.length, counts[partition], partition)
      // Draw the marks without clipping: any ink overflowing a field or the outer edge is visible to the test.
      const marksOnly = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="360" height="402" viewBox="0 0 120 134">${defs}${uses.join('')}</svg>`
      const [marks, background] = await Promise.all(
        [marksOnly, svg.replace(/<use\b[^>]+\/>/g, '')].map((s) =>
          sharp(Buffer.from(s)).ensureAlpha().raw().toBuffer(),
        ),
      )
      const fieldRgb = rgb(a.field),
        secondRgb = rgb(a.second)
      let count = 0
      for (let i = 0; i < marks.length; i += 4) {
        if (marks[i + 3] < 230) continue
        assert.equal(background[i + 3], 255, `${shape} ${partition}: contour`)
        const color = marks.subarray(i, i + 3),
          field = background.subarray(i, i + 3)
        if (color.equals(primary))
          assert.ok(field.equals(fieldRgb), `${shape} ${partition}: champ principal`)
        if (color.equals(secondary))
          assert.ok(field.equals(secondRgb), `${shape} ${partition}: second champ`)
        count++
      }
      assert.ok(count > 400, `${shape} ${partition}: gravures visibles`)
    }
})

function insideCell(x: number, y: number, c: Cell) {
  return c.polygon.every(([u, v], i) => {
    const [w, z] = c.polygon[(i + 1) % c.polygon.length]
    return (w - u) * (y - v) - (z - v) * (x - u) >= -0.001
  })
}
test('Chaque disposition proposée accueille des figures larges ou étroites sur les quatre écus', () => {
  const samples = ['M8 88L248 88L248 168L8 168Z', 'M98 8L158 8L158 248L98 248Z']
  for (const shape of Object.keys(shields))
    for (const partition of Object.keys(partitions))
      for (const layout of layoutChoices(partition)) {
        const a = {
          ...base,
          shape,
          partition,
          studio: { ...base.studio, layout, distribution: 'Chaque emplacement' as const },
        }
        const cells = cellsFor(a)
        assert.ok(validArms(a))
        assert.ok(cells.length >= 1 && cells.length <= 4)
        assert.equal(new Set(cells.map((c) => c.figure)).size, cells.length)
        for (const c of cells)
          for (const d of samples) {
            assert.ok(c.fields.length >= 1)
            const { x, y, scale, ink } = fitFigure(c, d, 'Grande')
            assert.ok(Number.isFinite(scale) && scale > 0)
            for (const dx of [-1, 1])
              for (const dy of [-1, 1])
                assert.ok(
                  insideCell(
                    x + (dx * ink.width * scale) / 2,
                    y + (dy * ink.height * scale) / 2,
                    c,
                  ),
                  `${shape}, ${partition}, ${layout}, ${c.label}`,
                )
          }
      }
})

test('Quatre quartiers indépendants, répétition, couleurs inversées et compatibilité des compositions précédentes', () => {
  const old = {
    ...base,
    partition: 'Parti',
    studio: { ...base.studio, layout: 'En quartiers alternés' as const },
  }
  assert.ok(validArms(old))
  assert.equal(cellsFor(old).length, 4)
  assert.ok(validArms(defaultArms))
  let a = prepareArrangement({
    ...base,
    partition: 'Écartelé',
    second: 'Argent',
    studio: {
      ...base.studio,
      companion: 'Roue',
      companionColor: 'Azur',
      distribution: 'Chaque emplacement',
    },
  })
  const original = figurePalette(a, cellsFor(a))
  a = editFigure(a, 1, { charge: 'Épée', size: 'Petite', orientation: 'Contournée' })
  assert.deepEqual(a.studio.third, original[2])
  assert.equal(a.studio.orientation, 'Naturelle')
  a = editFigure(a, 2, { charge: 'Chêne arraché', color: 'Gueules' })
  a = editFigure(a, 3, { charge: 'Abeille', color: 'Or' })
  assert.ok(validArms(a))
  assert.ok(contrast(a) >= 3)
  assert.match(shieldSvg(a), /id="fourth"/)
  assert.ok(contrast(editFigure(a, 2, { color: 'Argent' })) < 3)
  assert.equal(
    validArms({ ...a, studio: { ...a.studio, third: { ...a.studio.third, charge: 'Inconnue' } } }),
    false,
  )
  const reversed = { ...a, studio: { ...a.studio, distribution: counterchanged } }
  assert.ok(validArms(reversed))
  assert.ok(contrast(reversed) >= 3)
  assert.deepEqual(Object.keys(drawingsFor(reversed)), ['Griffon'])
  const marks = shieldSvg(reversed).match(/<use\b[^>]*\bfill="(#[\da-f]+)"/g)!
  assert.deepEqual(
    marks.map((mark) => mark.slice(-8, -1)),
    [tinctures.Argent, tinctures.Azur, tinctures.Azur, tinctures.Argent],
  )
  assert.equal(validArms({ ...reversed, partition: 'Uni' }), false)
  const repeated = { ...a, studio: { ...a.studio, distribution: 'Même figure' as const } }
  assert.deepEqual(Object.keys(drawingsFor(repeated)), ['Griffon'])
  assert.equal(cellsFor(repeated).length, 4)
  assert.equal(composeShield(a, drawingsFor(a)), shieldSvg(JSON.parse(JSON.stringify(a))))
})
