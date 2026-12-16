import { fencingArt } from './escrime-catalogue'
import data from '../data/iconographie-interface.json'
import portraits from '../data/portraits-metiers.json'

export type EditorialArt = { src: string; thumb?: string; alt: string; caption?: string; width?: number; height?: number; thumbWidth?: number; thumbHeight?: number; fit?: 'cover'|'contain' }
export const libraryArt: Record<string, EditorialArt> = data.library
export const courtArt: Record<string, EditorialArt> = {...data.court, atlas: data.court.carte}
export const extraArt: Record<string, EditorialArt> = data.other
export const volumeArt: Record<string, EditorialArt> = data.volumes
// Le JSON est l'inventaire des images éditoriales et non un registre d'armoiries.
export const uniformologyArt: Record<'apparat'|'expedition'|'gardes', EditorialArt> = {
  apparat:{...data.uniformology.apparat,fit:'contain'},
  expedition:{...data.uniformology.expedition,fit:'contain'},
  gardes:{...data.uniformology.gardes,fit:'contain'},
}
const newSkills: Record<string, EditorialArt> = data.skillDedicated
const duelArt:EditorialArt={src:'/art/fresques/duel-devant-temoins.webp',thumb:'/art/fresques/duel-devant-temoins-vignette.webp',alt:'Deux adversaires croisent leurs lames devant témoins.',width:839,height:316,fit:'contain'}
const balletArt:EditorialArt={src:'/art/fresques/bal-sous-les-etoiles.webp',thumb:'/art/fresques/bal-sous-les-etoiles-vignette.webp',alt:'Des couples dansent sous les lanternes des Maisons.',width:1448,height:1086,fit:'contain'}
export const fencingJobArtwork:Record<string,EditorialArt>={DUELLISTE_COUR:fencingArt['cercle-argent']??duelArt,LAME_LIBRE:fencingArt['capitaines']??{src:'/art/fresques/champion-de-maison.webp',thumb:'/art/fresques/champion-de-maison-vignette.webp',alt:'Une figure en armure et cape pose la main sur une balustrade.',width:1122,height:1402,fit:'contain'}}
const fallback: Record<string, EditorialArt> = {
  HOSPITALITE:{src:'/art/fresques/banquet-des-delegations.webp',thumb:'/art/fresques/banquet-des-delegations-vignette.webp',alt:'Deux convives se passent un pain rond à la table des délégations.',width:1448,height:1086,fit:'contain'},
  ESCRIME:fencingArt.varka??duelArt,
  BOTTES_ESCRIME:fencingArt['six-mesures']??duelArt,
  BALLET_DES_LAMES:balletArt,
  COMBAT_CONVENTIONNEL:{...data.skillFallback.COMBAT_CONVENTIONNEL,fit:'contain'},
  PROTECTION:{...data.skillFallback.PROTECTION,fit:'contain'},
}
const originalSkillIds = ['ARCHIVES','CARTOGRAPHIE','COMPTES','NEGOCE','ANALYSE','LOGISTIQUE','RECHERCHE','NAVIGATION'] as const
const original = new Set<string>(originalSkillIds)
export const dedicatedSkillIds = [...originalSkillIds,...Object.keys(newSkills)]
export function skillArtwork(id: string): EditorialArt | undefined {
  if (Object.hasOwn(newSkills,id)) return newSkills[id]
  if (original.has(id)) {
    const scene = portraits[id as keyof typeof portraits]
    return { src: '/art/metiers/' + scene.file + '.webp', alt: scene.alt, width:scene.width, height:scene.height }
  }
  return Object.hasOwn(fallback, id) ? fallback[id] : undefined
}
export const missingDedicatedSkillIds = Object.keys(fallback)
export function collectionCover(id: string): EditorialArt | undefined {
  return ({ mondes: libraryArt.monde, lignages: libraryArt.archives, articles: extraArt.articles, complaintes: extraArt.complaintes } as Record<string, EditorialArt>)[id]
}
export function uniformologyForJob(id: string): EditorialArt[] {
  return id==='LEGIONNAIRE' ? [uniformologyArt.apparat,uniformologyArt.expedition] : id==='GARDE' ? [uniformologyArt.gardes] : []
}
