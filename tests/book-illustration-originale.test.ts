import assert from 'node:assert/strict'
import {test} from 'node:test'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import sharp from 'sharp'
import originalLot4 from '../data/iconographie-originale-lot4.json'
import {books} from '../lib/catalogue'
import {illustrationForBookHeading} from '../lib/world-book-art'
import {bookIllustrationPlan,illustrationAsset} from '../lib/book-illustration-plan'

test('Lot 4 : chaque création est liée à une rubrique canonique, affichée et disponible en trois tailles',async()=>{
  const list=await books()
  assert.ok(originalLot4.length>0)
  const refs=new Set<string>(), hashes=new Map<string,string>()
  for(const item of originalLot4){
    const book=list.find(b=>b.slug===item.book)!
    assert.ok(book,item.book)
    const matches=book.body.flatMap(([k,t],i)=>k==='h'&&t===item.heading?[i]:[])
    assert.equal(matches.length,1,item.book+'/'+item.heading)
    const index=matches[0],ref=book.slug+'/'+index
    assert.ok(!refs.has(ref),ref)
    refs.add(ref)
    const scene=illustrationForBookHeading(book,index)!
    const src='/art/fresques/'+item.file+'.webp'
    assert.equal(illustrationAsset(scene),src,ref)
    assert.equal(bookIllustrationPlan(book,0,book.body.length).get(src)?.index,index,ref)
    assert.ok(item.alt&&item.caption,ref)
    for(const [suffix,width] of [['',item.width],['-lecture',800],['-vignette',360]] as const){
      const path=join(process.cwd(),'public','art','fresques',item.file+suffix+'.webp')
      const info=await sharp(path).metadata()
      assert.equal(info.format,'webp',path)
      assert.equal(info.width,width,path)
      assert.ok(Math.abs((info.height??0)-item.height*width/item.width)<=1,path)
      if(!suffix){
        const hash=createHash('sha256').update(await readFile(path)).digest('hex')
        assert.ok(!hashes.has(hash)||hashes.get(hash)===item.file,'Deux créations distinctes ont la même empreinte')
        hashes.set(hash,item.file)
      }
    }
  }
})
