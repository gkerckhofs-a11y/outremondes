import raw from '../data/ballet-des-lames.json'
import images from '../data/escrime-art.json'
export const fencingSchools=raw.schools
export const fencingRanks=raw.ranks
export const advancedBottes=raw.advancedBottes
export const fencingPolicy=raw.proposal
export type FencingArt={src:string;thumb?:string;alt:string;caption:string;width:number;height:number;thumbWidth?:number;thumbHeight?:number;fit?:'contain'}
export const fencingArt:Record<string,FencingArt>=Object.fromEntries(Object.entries(images).map(([id,art])=>[id,{...art,fit:'contain' as const}]))
export const fencingJobIds=['DUELLISTE_COUR','LAME_LIBRE'] as const
export const fencingSkillIds=['ESCRIME','BOTTES_ESCRIME','BALLET_DES_LAMES'] as const
export const folding=(value:string)=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('fr-BE').replace(/[’']/g,' ').replace(/\s+/g,' ').trim()
