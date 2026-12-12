import { fencingArt,fencingSchools } from './escrime-catalogue'
import frescoes from '../data/fresques-du-monde.json'
import military from '../data/illustrations-combats.json'
import ceremonies from '../data/illustrations-ceremonies.json'
import portraits from '../data/portraits-metiers.json'
import collection from '../data/iconographie-du-monde.json'
import { catalogue } from './catalogue'
import { readingKey, type ReadingKey } from './related-readings'

export type Illustration = Pick<(typeof frescoes)[number], 'file' | 'width' | 'height' | 'alt' | 'caption'> & {
  passages?: string[]
  src?: string
  planet?: string
}

const illustrations = new Map<ReadingKey, Illustration>(
  frescoes.map(scene => [scene.book + '/' + scene.heading, scene]),
)
for (const scene of [...military, ...ceremonies]) {
  for (const passage of scene.passages) illustrations.set(readingKey(passage), scene)
}

// Reused scenes retain their visual description. Their original historical caption belongs to its own passage.
const subjects = new Map<string, Illustration>()
for (const scene of [...frescoes, ...military, ...ceremonies]) {
  subjects.set(scene.file, { ...scene, caption: '', passages: undefined })
}
for (const scene of Object.values(portraits)) {
  subjects.set(scene.file, { ...scene, src: '/art/metiers/' + scene.file + '.webp', caption: '' })
}
for (const [file, scene] of Object.entries(collection.scenes)) {
  subjects.set(file, { ...scene, file, src: '/art/chroniques/' + file + '.webp', caption: '' })
}
for (const planet of catalogue.planets) {
  subjects.set('@' + planet.id, {
    file: '@' + planet.id, src: '/planche/paysage/' + planet.id, planet: planet.id,
    width: 720, height: 480, alt: 'Paysage de ' + planet.name + ' · ' + planet.tag,
    caption: planet.name + ' · ' + planet.tag,
  })
}
for (const [book, assignments] of Object.entries(collection.passages)) {
  for (const [heading, subject] of Object.entries(assignments)) {
    const scene = subjects.get(subject)
    if (!scene) throw Error('Illustration inconnue dans ' + book + ' · ' + subject)
    illustrations.set(book + '/' + heading, scene)
  }
}

for(const school of fencingSchools){
  const scene=fencingArt[school.id]
  if(scene)illustrations.set('monde-4/'+school.heading,{file:'escrime-'+school.id,...scene})
}

export function illustrationFor(passage: string) {
  return illustrations.get(readingKey(passage))
}
