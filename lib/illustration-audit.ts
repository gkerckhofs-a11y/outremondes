/** Build-time only: audit original static content, without querying player data. */
import {createHash} from 'node:crypto'
import {readFile,open} from 'node:fs/promises'
import {join} from 'node:path'
import sharp from 'sharp'
import {renderToStaticMarkup} from 'react-dom/server'
import {Confins} from '../ui/confins'
import {Codex} from '../ui/medical-codex'
import {ImperialArmorial,ImperialArms} from '../ui/imperial-armorial'
import {Supplements} from '../ui/world-supplements'
import {figures} from './confins'
import {armorialGroups,shieldFile} from '../ui/institution-arms'
import {books,type Book} from './catalogue'
import {bookIllustrationCandidates,bookIllustrationPlan,illustrationAsset,illustrationAssetKey,type IllustrationPlacement} from './book-illustration-plan'
import {libraryArt,volumeArt} from './editorial-art'
import landscapes from '../data/paysages/index.json'

export type Assignment={ref:string;asset:string}
export type Scope={page:string;assignments:Assignment[]}
export type Variant={asset:string;variant:string;ref:string}
export type Reuse={page:string;asset:string;first:string;second:string}
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0
const order=(a:Reuse,b:Reuse)=>compare(reuseKey(a),reuseKey(b))
export const reuseKey=(r:Reuse)=>JSON.stringify([r.page,r.asset,r.first,r.second])

// Heading-based identities survive inserting paragraphs. For repeated headings
// the previous heading and occurrence distinguish the actual sections.
function passageRef(book:Book,p:IllustrationPlacement){
  const title=book.body[p.index][1]
  const matches=book.body.flatMap(([k,t],i)=>k==='h'&&t===title?[i]:[])
  if(matches.length<2)return p.passage
  const previous=book.body.slice(0,p.index).reverse().find(([k])=>k==='h')?.[1]??''
  const context=matches.filter(i=>i<=p.index&&(book.body.slice(0,i).reverse().find(([k])=>k==='h')?.[1]??'')===previous)
  return p.passage+' [après '+previous+' · '+context.length+']'
}

// The annexes are pure editorial components. Render their real markup in the
// audit so a future JSX change cannot evade a duplicated image. No database.
function staticImages(html:string,ref:string):Assignment[]{
  return [...html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"[^>]*>/g)].map((m,i)=>({ref:ref+' · image '+(i+1),asset:illustrationAssetKey(m[1])}))
}

export function assignmentScopes(list:Book[]):Scope[]{
  const vol=(book:Book)=>({ref:'@couverture',asset:illustrationAssetKey(volumeArt[book.slug].src)})
  const scopes=list.map(book=>{
    const candidates=bookIllustrationCandidates(book,0,book.body.length)
    const assignments=candidates.map(p=>({ref:passageRef(book,p),asset:illustrationAsset(p.scene)}))
    if(volumeArt[book.slug])assignments.push(vol(book))
    return {page:(book.category==='guide'?'/regles/':'/bibliotheque/')+book.slug,assignments}
  })
  // Also catch covers reused as thumbnails for another volume on one shelf.
  // Cross-page reuse remains valid: the same planet/crest can appear in the Atlas.
  for(const [category,page,cover] of [['monde','/bibliotheque/mondes',libraryArt.monde],['guide','/regles',libraryArt.regles]] as const){
    scopes.push({page,assignments:[{ref:'@chapeau',asset:illustrationAssetKey(cover.src)},...list.filter(b=>b.category===category&&volumeArt[b.slug]).map(b=>({ref:b.slug,asset:vol(b).asset}))]})
  }
  const shelf=scopes.find(s=>s.page==='/bibliotheque/mondes')!
  shelf.assignments.push(...staticImages(renderToStaticMarkup(Supplements()),'Annexes'),...staticImages(renderToStaticMarkup(ImperialArms({})),'Armes impériales'))
  scopes.push({page:'/bibliotheque/medecine',assignments:staticImages(renderToStaticMarkup(Codex({query:'',doctor:false})),'Codex public')})
  scopes.push({page:'/bibliotheque/armorial',assignments:staticImages(renderToStaticMarkup(ImperialArmorial({books:list,atelier:false})),'Armorial')})
  scopes.push({page:'/bibliotheque/confins',assignments:staticImages(renderToStaticMarkup(Confins({})),'Galerie des capitaines')})
  for(const figure of figures)scopes.push({page:figure.href,assignments:staticImages(renderToStaticMarkup(Confins({slug:figure.id})),figure.captain)})
  return scopes
}
/** Every display source used by the reader or the shelf must depict its own
 * original. This catches a correct link paired with a wrong responsive image. */
export function illustrationVariants(list:Book[]):Variant[]{
  const pairs=new Map<string,Variant>()
  function add(asset:string,variant:string|undefined,ref:string){
    if(variant&&asset!==variant)pairs.set(JSON.stringify([asset,variant]),{asset,variant,ref})
  }
  for(const book of list){
    for(const p of bookIllustrationCandidates(book,0,book.body.length)){
      const scene=p.scene,asset=illustrationAsset(scene),ref=book.slug+' · '+p.passage
      add(asset,scene.src,ref)
      add(asset,scene.readingSrc,ref)
      if(!scene.src){
        const base='/art/fresques/'+scene.file
        if(scene.width>360)add(asset,base+'-vignette.webp',ref)
        if(scene.width>960)add(asset,base+'-lecture.webp',ref)
      }
    }
    const cover=volumeArt[book.slug]
    if(cover){
      const asset=illustrationAssetKey(cover.src)
      add(asset,cover.src,book.slug+' · couverture')
      add(asset,cover.thumb,book.slug+' · miniature')
    }
  }
  for(const [name,art] of Object.entries({monde:libraryArt.monde,regles:libraryArt.regles})){
    add(illustrationAssetKey(art.src),art.thumb,name+' · miniature du chapeau')
  }
  for(const [,ids] of armorialGroups)for(const id of ids)add(shieldFile(id),shieldFile(id,true),'Armorial · '+id)
  return [...pairs.values()]
}
export function repeatedAssignments(scopes:Scope[]):Reuse[]{
  const result:Reuse[]=[]
  for(const {page,assignments} of scopes){
    const grouped=new Map<string,Set<string>>()
    for(const a of assignments){
      const refs=grouped.get(a.asset)??new Set()
      refs.add(a.ref)
      grouped.set(a.asset,refs)
    }
    for(const [asset,refs] of grouped){
      const sorted=[...refs].sort(compare)
      for(let i=0;i<sorted.length;i++)for(let j=i+1;j<sorted.length;j++)
        result.push({page,asset,first:sorted[i],second:sorted[j]})
    }
  }
  return result.sort(order)
}
export function compareReuses(actual:Reuse[],approved:Reuse[]){
  const seen=new Set(actual.map(reuseKey)),allowed=new Set(approved.map(reuseKey))
  return {added:actual.filter(x=>!allowed.has(reuseKey(x))),obsolete:approved.filter(x=>!seen.has(reuseKey(x)))}
}

type Fingerprint={hash:string;ratio:number;pixels:Buffer}
/** Compare full composition, not subject/style: a resized or differently encoded
 * copy should still match, whereas two independently drawn coats of arms should not. */
export async function fingerprint(bytes:Buffer):Promise<Fingerprint>{
  const image=sharp(bytes,{failOn:'error'})
  const m=await image.metadata()
  if(!m.width||!m.height)throw Error('Image sans dimensions')
  const rotated=(m.orientation??1)>=5
  let ratio=rotated?m.height/m.width:m.width/m.height
  let normalized=image.rotate()
  // The armorial thumbnails are padded with transparent pixels to a common
  // canvas. Compare the actual shield, not its deliberately different margin.
  if(m.hasAlpha){
    const {data,info}=await image.rotate().ensureAlpha().toColourspace('srgb').raw().toBuffer({resolveWithObject:true})
    let left=info.width,top=info.height,right=-1,bottom=-1
    for(let y=0;y<info.height;y++)for(let x=0;x<info.width;x++){
      if(data[(y*info.width+x)*info.channels+info.channels-1]>32){
        left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y)
      }
    }
    if(right<left||bottom<top)throw Error('Image entièrement transparente')
    const width=right-left+1,height=bottom-top+1
    ratio=width/height
    normalized=sharp(data,{raw:{width:info.width,height:info.height,channels:info.channels}}).extract({left,top,width,height})
  }
  const pixels=await normalized.flatten({background:'#ffffff'}).resize(32,32,{fit:'fill'}).toColourspace('srgb').removeAlpha().raw().toBuffer()
  return {hash:createHash('sha256').update(bytes).digest('hex'),ratio,pixels}
}
export function imageSimilarity(a:Fingerprint,b:Fingerprint):'exacte'|'très proche'|undefined{
  if(a.hash===b.hash)return 'exacte'
  if(Math.abs(Math.log(a.ratio/b.ratio))>.04||a.pixels.length!==b.pixels.length)return
  let sum=0
  for(let i=0;i<a.pixels.length;i++)sum+=Math.abs(a.pixels[i]-b.pixels[i])
  if(sum/a.pixels.length<=5)return 'très proche'
}
async function loadAsset(src:string):Promise<Buffer>{
  if(src.startsWith('/art/')&&!src.includes('..'))return readFile(join(process.cwd(),'public',src.slice(1)))
  const prefix='/planche/paysage/'
  if(src.startsWith(prefix)){
    const id=src.slice(prefix.length)
    const entry=(landscapes as unknown as Record<string,[string,number,number]>)[id]
    if(!entry)throw Error('Paysage absent de l’inventaire : '+id)
    const [pack,start,length]=entry, file=await open(join('data','paysages',pack+'.pack'),'r')
    try{
      const data=Buffer.alloc(length)
      if((await file.read(data,0,length,start)).bytesRead!==length)throw Error('Planche incomplète : '+id)
      return data
    }finally{await file.close()}
  }
  throw Error('Source non contrôlable : '+src)
}
export async function auditScopes(scopes:Scope[],load:(src:string)=>Promise<Buffer>=loadAsset,variants:Variant[]=[]){
  const cache=new Map<string,Promise<Fingerprint>>()
  const read=(src:string)=>{
    if(!cache.has(src))cache.set(src,load(src).then(fingerprint).catch(e=>{throw Error(src+' : '+String(e))}))
    return cache.get(src)!
  }
  const duplicates:{page:string;first:Assignment;second:Assignment;similarity:string}[]=[]
  // Cache across pages; decode sequentially to bound the peak memory.
  for(const {page,assignments} of scopes){
    const unique=[...new Map(assignments.map(a=>[a.asset,a])).values()]
    const prints:Fingerprint[]=[]
    for(const a of unique)prints.push(await read(a.asset))
    for(let i=0;i<unique.length;i++)for(let j=i+1;j<unique.length;j++){
      const similarity=imageSimilarity(prints[i],prints[j])
      if(similarity)duplicates.push({page,first:unique[i],second:unique[j],similarity})
    }
  }
  const mismatched:Variant[]=[]
  for(const v of variants)if(!imageSimilarity(await read(v.asset),await read(v.variant)))mismatched.push(v)
  return {duplicates,mismatched,assets:cache.size}
}
export async function libraryAuditInventory(){
  // Include the Nexus, even when hidden from players. The Comptoirs manuscript
  // is outside the illustrated collection until its editorial switch is activated.
  const prior=process.env.OUTRECIEL_V51_EDITORIAL
  process.env.OUTRECIEL_V51_EDITORIAL='1'
  try{
    const list=await books()
    return {list,scopes:assignmentScopes(list),variants:illustrationVariants(list),scenes:list.reduce((n,b)=>n+bookIllustrationPlan(b,0,b.body.length).size,0)}
  }finally{if(prior===undefined)delete process.env.OUTRECIEL_V51_EDITORIAL;else process.env.OUTRECIEL_V51_EDITORIAL=prior}
}
