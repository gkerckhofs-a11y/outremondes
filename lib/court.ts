import { tinctures } from './armorial'
import type { Db } from './db'
import { one } from './db'

export const gallery = '/art/regence/galerie-orbitale.webp'
export const mural = (name: string) => '/art/fresques/' + name + '-lecture.webp'

export type Room = {
  art: string
  field?: string
  trim?: string
  arms?: { id: string; name: string; image?: string }
}

const imperial: Room = { art: gallery, field: '#20436d', trim: '#d8b979' }
export const rooms = {
  imperial,
  oracle: { art: '/art/nexus/oracle.webp', field: '#172c46', trim: '#d9b677' },
  lords: { art: mural('chambre-des-lords'), field: '#703846', trim: '#ddb881' },
  guildes: { art: mural('deliberation-des-chambres'), field: '#1e5257', trim: '#cda979' },
  saison: { art: mural('bal-sous-les-etoiles'), field: '#633f58', trim: '#e0bd87' },
  lettre: { art: mural('conversations-a-couvert'), field: '#594243', trim: '#d8bb8d' },
  agora: { art: mural('parole-devant-l-assemblee'), field: '#385574', trim: '#debe81' },
  atlas: { art: mural('cartes-du-ciel'), field: '#203d56', trim: '#c3cdbf' },
  salle: { art: mural('galerie-de-solance'), field: '#344956', trim: '#cbb57d' },
} satisfies Record<string, Room>

// The six liveries follow the published armorial. Player houses use their registered shield.
const ducalRooms: Record<string, Room> = {
  valdrenn: { art: '/art/regence/conseil-valdrenn.webp', field: '#254832', trim: '#dfbd76' },
  varkhan: { art: mural('officier-en-grande-tenue'), field: '#743644', trim: '#e3e1dc' },
  sereim: { art: mural('reception-diplomatique'), field: '#264c6d', trim: '#e3bd6e' },
  aelys: { art: mural('union-devant-les-lignages'), field: '#623d70', trim: '#f3ede0' },
  kryos: { art: mural('port-du-ciel'), field: '#273038', trim: '#bccebd' },
  ordan: { art: mural('cartes-du-ciel'), field: '#aa2032', trim: '#df9159' },
}

export type HouseRoom = Room & { name: string; motto: string; arms: NonNullable<Room['arms']> }
export async function houseRoom(db: Db, id: string): Promise<HouseRoom | undefined> {
  const h = await one(db, `SELECT h.id,h.name,h.motto,h.image,h.overlord,
      d.composition->>'field' AS field,d.composition->>'metal' AS metal
    FROM houses h LEFT JOIN founding_designs d ON d.house=h.id WHERE h.id=$1`, [id])
  if (!h) return undefined
  const official = ducalRooms[h.id]
  const inherited = ducalRooms[h.overlord] || rooms.salle
  const personal = {
    art: h.overlord === 'valdrenn' ? mural('banquet-des-delegations') : inherited.art,
    field: Object.hasOwn(tinctures, h.field) ? tinctures[h.field] : inherited.field,
    trim: Object.hasOwn(tinctures, h.metal) ? tinctures[h.metal] : inherited.trim,
  }
  return { ...(official || personal), name: h.name, motto: h.motto, arms: { id: h.id, name: h.name, image: h.image } }
}

type Society = {
  name: string; guild: boolean; room: Room; book: 'monde-7' | 'monde-4'
  chapter: number; motto: string; readings: number[]
}
// The chapter and passage anchors refer to the public Livre des Guildes and Livre des Lames.
export const societies: Record<string, Society> = {
  commerce: {
    name: 'Guilde du Commerce', guild: true, book: 'monde-7', chapter: 38, readings: [45,54,60],
    motto: 'Que la parole circule aussi sûrement que les biens.',
    room: { art: mural('reception-diplomatique'), field: '#274c69', trim: '#e0ae6e' },
  },
  sciences: {
    name: 'Guilde des Sciences', guild: true, book: 'monde-7', chapter: 70, readings: [77,86,92],
    motto: 'Que le savoir soit éprouvé avant d’être proclamé.',
    room: { art: mural('cartes-du-ciel'), field: '#324b4a', trim: '#bed5bb' },
  },
  arts: {
    name: 'Guilde des Arts', guild: true, book: 'monde-7', chapter: 103, readings: [110,128,135],
    motto: 'Ce qui fut accompli appartient aux actes. Ce qui sera retenu appartient à la mémoire.',
    room: { art: mural('complainte-au-port'), field: '#67425d', trim: '#dfbf7d' },
  },
  reliquaire: {
    name: 'Ordre du Reliquaire', guild: false, book: 'monde-4', chapter: 40, readings: [43,47,52],
    motto: 'Garder sans posséder. Servir sans oublier.',
    room: { art: mural('adoubement-devant-le-chapitre'), field: '#655445', trim: '#edda9f' },
  },
  veilleurs: {
    name: 'Ordre des Veilleurs', guild: false, book: 'monde-4', chapter: 59, readings: [62,65,70],
    motto: 'La lame obéit à la conscience. La conscience répond de ses actes.',
    room: { art: mural('chemins-de-la-chevalerie'), field: '#293e59', trim: '#c3d0db' },
  },
  aube: {
    name: 'Ordre de l’Aube', guild: false, book: 'monde-4', chapter: 77, readings: [80,84,89],
    motto: 'Ce que nous découvrons, nous devrons en répondre.',
    room: { art: mural('remise-d-une-distinction'), field: '#794c3b', trim: '#eddecc' },
  },
  seuil: {
    name: 'Ordre du Seuil', guild: false, book: 'monde-4', chapter: 95, readings: [97,100,102],
    motto: 'Nulle bannière au-delà du serment.',
    room: { art: mural('seuil-de-l-imperium'), field: '#293c61', trim: '#cad7df' },
  },
}
