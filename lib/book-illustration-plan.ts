import type {Book} from './catalogue'
import {illustrationForBookHeading,type Illustration} from './world-book-art'
import {readingKey,type ReadingKey} from './related-readings'
import {ruleHeading} from './rulebook'
import frescoes from '../data/fresques-du-monde.json'
import military from '../data/illustrations-combats.json'
import ceremonies from '../data/illustrations-ceremonies.json'

/** One visual identity for the original and the responsive variants of a fresco. */
export function illustrationAssetKey(src:string):string {
  return src.startsWith('/art/fresques/')
    ? src.replace(/-(?:lecture|vignette)\.webp$/u,'.webp')
    : src
}
export function illustrationAsset(scene:Illustration):string {
  return illustrationAssetKey(scene.src ?? '/art/fresques/'+scene.file+'.webp')
}

// When a fresco was explicitly assigned to a passage before the reuse catalogue
// was added, keep it there instead of consuming it at an earlier generic heading.
const originals = new Map<ReadingKey,Set<string>>()
function original(passage:string,file:string){
  const key=readingKey(passage)
  const files=originals.get(key)??new Set<string>()
  files.add(file)
  originals.set(key,files)
}
for(const scene of frescoes)original(scene.book+'/'+scene.heading,scene.file)
for(const scene of [...military,...ceremonies])
  for(const passage of scene.passages)original(passage,scene.file)

export type IllustrationPlacement = {
  index:number
  passage:string
  scene:Illustration
  original:boolean
}
/** The unfiltered offers, shared by the reader and the regression audit.
 * Keeping these visible to the audit prevents a new duplicate from being
 * silently hidden by the display plan. */
export function bookIllustrationCandidates(book:Book,start:number,end:number) {
  const candidates:IllustrationPlacement[]=[]
  const guide=book.category==='guide'
  function offer(index:number,passage:string){
    const scene=illustrationForBookHeading(book,index,passage)
    if(!scene)return
    const preferred=!guide && Boolean(originals.get(readingKey(passage))?.has(scene.file))
    candidates.push({index,passage,scene,original:preferred})
  }
  for(let i=start;i<end;i++){
    const [kind,heading]=book.body[i]
    if(kind!=='h')continue
    if(guide && ruleHeading(heading))offer(i,heading)
    const next=book.body[i+1]
    if(!guide && next?.[0]!=='p')offer(i,book.slug+'/'+heading)
    if(next?.[0]==='p' && i+1<end &&
      !(guide && i+1===3 && /nobl|bouclier|lame/i.test(next[1])))
      offer(i,book.slug+'/'+heading)
  }
  return candidates
}
export function bookIllustrationPlan(book:Book,start:number,end:number) {
  const selected=new Map<string,IllustrationPlacement>()
  for(const placement of bookIllustrationCandidates(book,start,end)){
    const key=illustrationAsset(placement.scene)
    const prior=selected.get(key)
    if(!prior || (placement.original && !prior.original))selected.set(key,placement)
  }
  return selected
}
