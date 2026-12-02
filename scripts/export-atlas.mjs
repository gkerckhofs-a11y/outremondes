import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
const out = process.argv[2] || 'docs/recette-v11'
await mkdir(out, { recursive: true })
const json = async (path) => JSON.parse(await readFile(path, 'utf8'))
const { systems, planets } = await json('data/catalogue.json')
const worlds = await json('data/mondes-accueil.json')
const index = await json('data/atlas/index.json')
const csv = (value) =>
  '"' + String(Array.isArray(value) ? value.join(' · ') : value).replaceAll('"', '""') + '"'
async function save(name, labels, data) {
  await writeFile(
    join(out, name),
    '\uFEFF' + [labels, ...data].map((line) => line.map(csv).join(';')).join('\n') + '\n',
  )
}
const fields = [
  'id',
  'name',
  'banner',
  'system',
  'profile',
  'opening',
  'biome',
  'geography',
  'history',
  'custom',
  'dress',
  'palette',
  'figures',
  'viability',
  'route',
  'alt',
]
await save(
  'notices-auteurs.csv',
  [
    'Identifiant',
    'Nom officiel proposé',
    'Bannière',
    'Système',
    'Profil',
    'Ouverture initiale',
    'Environnement',
    'Géographie',
    'Histoire',
    'Coutumes',
    'Tenues',
    'Couleurs',
    'Meubles',
    'Viabilité',
    'Accès',
    'Description du visuel',
  ],
  worlds.map((w) => fields.map((k) => w[k])),
)
const assets = []
for (const [type, items] of [
  ['s', systems],
  ['p', [...planets, ...worlds]],
]) {
  for (const item of items) {
    const key = type + '/' + item.id,
      [bundle, offset, length] = index[key]
    const bytes = (await readFile('data/atlas/' + bundle + '.pack')).subarray(
      offset,
      offset + length,
    )
    assets.push([
      key,
      item.name,
      type === 's' ? 'Système' : 'Planète',
      item.system || item.name,
      item.alt || item.tag || 'Planche stellaire de ' + item.name,
      720,
      390,
      length,
      createHash('sha256').update(bytes).digest('hex'),
      '/planche/' + key,
      'Composition numérique originale pour Outreciel sur un ciel créé par génération d’image. Aucun visuel tiers incorporé.',
      'Proposition pour relecture par la régie',
    ])
  }
}
await save(
  'inventaire-illustrations.csv',
  [
    'Identifiant',
    'Sujet',
    'Échelle',
    'Système',
    'Texte alternatif',
    'Largeur',
    'Hauteur',
    'Octets',
    'SHA-256',
    'Route soumise à autorisation',
    'Crédit et provenance',
    'Statut éditorial à la livraison',
  ],
  assets,
)
