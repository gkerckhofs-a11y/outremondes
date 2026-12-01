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
} from '../lib/armorial'
import { counterchanged, fitFigure, layoutChoices, type Cell } from '../lib/armorial-layout'
import { drawingsFor, shieldSvg } from '../lib/armorial-server'

const base = studioArms({ ...defaultArms, charge: 'Griffon' })
const counts: Record<string, number> = {
  Uni: 1,
  Parti: 2,
  Coupé: 2,
  Tranché: 2,
  Taillé: 2,
  Chevron: 3,
  Écartelé: 4,
}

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
