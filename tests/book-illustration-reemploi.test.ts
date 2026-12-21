import {test} from 'node:test'
import assert from 'node:assert/strict'
import {join} from 'node:path'
import sharp from 'sharp'
import {books} from '../lib/catalogue'
import reuses from '../data/iconographie-reemploi.json'
import {illustrationForBookHeading} from '../lib/world-book-art'
import {bookIllustrationPlan,illustrationAsset} from '../lib/book-illustration-plan'

type Assignment={book:string;heading:string;after?:string;asset:keyof typeof reuses.assets}

test('Chaque réemploi correspond à une rubrique unique, une ressource existante et une scène visible',async()=>{
  const list=await books()
  const seen=new Set<string>()
  for(const assignment of reuses.assignments as Assignment[]){
    const book=list.find(b=>b.slug===assignment.book)!
    assert.ok(book,assignment.book)
    const matching=book.body.flatMap(([kind,heading],i)=>{
      if(kind!=='h'||heading!==assignment.heading)return []
      if(assignment.after!==undefined&&book.body.slice(0,i).reverse().find(([k])=>k==='h')?.[1]!==assignment.after)return []
      return [i]
    })
    assert.equal(matching.length,1,assignment.book+'/'+assignment.heading)
    const index=matching[0],key=book.slug+'/'+index
    assert.ok(!seen.has(key),key)
    seen.add(key)
    const scene=illustrationForBookHeading(book,index)!
    const asset=reuses.assets[assignment.asset]
    assert.equal(illustrationAsset(scene),asset.src,key)
    assert.equal(bookIllustrationPlan(book,0,book.body.length).get(asset.src)?.index,index,key)
  }
  for(const [key,asset] of Object.entries(reuses.assets)){
    const info=await sharp(join(process.cwd(),'public',asset.src)).metadata()
    assert.equal(info.width,asset.width,key)
    assert.equal(info.height,asset.height,key)
    assert.ok(asset.alt,key)
    if('readingSrc' in asset){
      const small=await sharp(join(process.cwd(),'public',asset.readingSrc)).metadata()
      assert.equal(small.width,768,key)
      assert.ok(Math.abs((small.height??0)-asset.height*768/asset.width)<=1,key)
    }
  }
})

test('Les six lignages, l’Ordre de l’Aube et les quatre lames nommées retrouvent leurs propres visuels',async()=>{
  const list=await books()
  const dynasties=list.find(b=>b.slug==='monde-2')!
  const families=['valdrenn','varkhan','sereim','aelys','kryos','ordan']
  const portraits=dynasties.body.flatMap(([k,t],i)=>k==='h'&&t==='Lignages et unions remarquables'?[illustrationForBookHeading(dynasties,i)?.src]:[])
  assert.deepEqual(portraits,families.map(id=>'/art/portraits-ducaux/'+id+'.webp'))
  const knights=list.find(b=>b.slug==='monde-4')!
  const plan=bookIllustrationPlan(knights,0,knights.body.length)
  for(const [heading,src] of Object.entries({
    'V. L’Ordre de l’Aube':'/art/institutions/aube.webp',
    'L’Aube éternelle':'/art/chroniques/aube-eternelle.webp',
    'La Dernière Parole':'/art/chroniques/derniere-parole.webp',
    'L’Étoile des Profondeurs':'/art/chroniques/etoile-des-profondeurs.webp',
    'L’Orée des mondes':'/art/chroniques/oree-des-mondes.webp',
  })){
    const placement=plan.get(src)
    assert.ok(placement,heading)
    assert.equal(knights.body[placement.index][1],heading)
  }
})
