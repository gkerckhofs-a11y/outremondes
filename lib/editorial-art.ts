import data from '../data/iconographie-interface.json'
import portraits from '../data/portraits-metiers.json'

export type EditorialArt = { src: string; thumb?: string; alt: string; caption?: string }
export const libraryArt: Record<string, EditorialArt> = data.library
export const courtArt: Record<string, EditorialArt> = data.court
export const extraArt: Record<string, EditorialArt> = data.other
export const volumeArt: Record<string, EditorialArt> = data.volumes

// Les huit scènes dédiées existantes n'ont pas de fichier -petit.
// Les autres compétences reçoivent une scène thématique provisoire.
const fallback: Record<string, EditorialArt> = data.skillFallback
export const dedicatedSkillIds = ['ARCHIVES','CARTOGRAPHIE','COMPTES','NEGOCE','ANALYSE','LOGISTIQUE','RECHERCHE','NAVIGATION'] as const
const dedicated = new Set<string>(dedicatedSkillIds)
export function skillArtwork(id: string): EditorialArt | undefined {
  if (dedicated.has(id)) {
    const scene = portraits[id as keyof typeof portraits]
    return { src: '/art/metiers/' + scene.file + '.webp', alt: scene.alt }
  }
  return Object.hasOwn(fallback, id) ? fallback[id] : undefined
}
export const missingDedicatedSkillIds = Object.keys(fallback)
export function collectionCover(id: string): EditorialArt | undefined {
  return ({ mondes: libraryArt.monde, lignages: libraryArt.archives, articles: extraArt.articles, complaintes: extraArt.complaintes } as Record<string, EditorialArt>)[id]
}
