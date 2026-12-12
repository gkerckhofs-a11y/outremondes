import { readFile,mkdir,copyFile,writeFile } from 'node:fs/promises'
import { resolve,join } from 'node:path'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

// Usage : node scripts/import-escrime-art.mjs /chemin/outreciel-escrime-assets
// Le manifeste et les fichiers sources doivent provenir du lot validé.
const source=resolve(process.argv[2]||'outreciel-escrime-assets')
const target=resolve('public/art/escrime')
const data=JSON.parse(await readFile('data/ballet-des-lames.json','utf8'))
const manifest=JSON.parse(await readFile(join(source,'manifest.json'),'utf8'))
const existing=JSON.parse(await readFile('data/escrime-art.json','utf8'))
const assetManifest=JSON.parse(await readFile('data/escrime-art-assets.json','utf8'))
const descriptions={
  'varka':'Représentation de la tradition Varka.',
  'cercle-argent':'Représentation du Cercle d’Argent.',
  'deux-clefs':'Représentation de l’école des Deux Clefs.',
  'gue-alren':'Deux duellistes sur les terres de Meros, près d’un cours d’eau.',
  'six-mesures':'Une salle d’escrime de Kareth et ses pratiquants.',
  'capitaines':'Deux capitaines croisent leurs lames dans un vaisseau.'
}
const planned=[]
for(const [id,entry] of Object.entries(manifest)){
  const school=data.schools.find(s=>s.id===id)
  if(!school)throw Error('École inconnue : '+id)
  for(const [role,suffix] of [['src','.webp'],['thumb','-vignette.webp']]){
    const f=entry[role]
    if(!f||f.name!==id+suffix)throw Error('Nom invalide : '+id+' / '+role)
    const bytes=await readFile(join(source,f.name))
    const hash=createHash('sha256').update(bytes).digest('hex')
    const m=await sharp(bytes).metadata()
    if(bytes.length!==f.bytes||hash!==f.sha256||m.format!=='webp'||m.width!==f.width||m.height!==f.height)throw Error('Intégrité de l’image : '+f.name)
    planned.push(f.name)
    const path='public/art/escrime/'+f.name
    const assetRecord={school:id,role,path,width:m.width,height:m.height,size:bytes.length,sha:createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex')}
    const index=assetManifest.findIndex(x=>x.path===path)
    if(index<0)assetManifest.push(assetRecord);else assetManifest[index]=assetRecord
  }
  existing[id]={src:'/art/escrime/'+entry.src.name,thumb:'/art/escrime/'+entry.thumb.name,
    alt:descriptions[id],caption:school.name+' — '+school.virtue,
    width:entry.src.width,height:entry.src.height,thumbWidth:entry.thumb.width,thumbHeight:entry.thumb.height,fit:'contain'}
}
if(planned.length===0)throw Error('Aucune illustration à importer.')
await mkdir(target,{recursive:true})
for(const name of planned)await copyFile(join(source,name),join(target,name))
await writeFile('data/escrime-art.json',JSON.stringify(existing,null,2)+'\n')
await writeFile('data/escrime-art-assets.json',JSON.stringify(assetManifest,null,2)+'\n')
console.log('Images contrôlées et importées : '+planned.length+'. Vérifiez git diff, puis lancez npm run typecheck et npm test.')
