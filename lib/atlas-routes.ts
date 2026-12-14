import { isResearchView } from './secrets-navigation'
// Navigation only: all existing operation routes keep their server-side guards.
export const atlasHome='/atlas'
export const atlasTabs=[
 ['carte','Carte stellaire',atlasHome],
 ['mondes','Les Mondes',atlasHome+'?vue=mondes'],
 ['voyages','Voyages','/atlas/reseau'],
 ['astrolabe','Astrolabe','/jeu/secrets'],
 ['expeditions','Expéditions','/jeu/exploration'],
 ['decouvertes','Découvertes',atlasHome+'?vue=decouvertes'],
] as const
export type AtlasTab=typeof atlasTabs[number][0]
export function atlasSection(path:string,view?:string|null):AtlasTab|undefined{
 if(path===atlasHome)return view==='mondes'?'mondes':view==='decouvertes'?'decouvertes':'carte'
 if(path==='/atlas/reseau'||path==='/jeu/voyages')return 'voyages'
 if(path==='/atlas/systemes'||path.startsWith('/atlas/systemes/'))return 'carte'
 if(path.startsWith('/atlas/'))return 'mondes'
 if(path==='/jeu/secrets'&&view!=='echoppes'&&!isResearchView(view))return view==='expeditions'?'expeditions':'astrolabe'
 if(path==='/jeu/exploration'||path==='/jeu/professions'&&view==='expeditions')return 'expeditions'
}
export function atlasWarHref(system?:string,world?:string){
 const q=new URLSearchParams({onglet:'guerre'})
 if(system)q.set('systeme',system)
 if(world)q.set('monde',world)
 return '/jeu/ma-maison?'+q.toString()
}
export function atlasWorldHref(id:string){return '/atlas/'+encodeURIComponent(id)}
