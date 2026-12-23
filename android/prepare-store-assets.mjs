import sharp from 'sharp'
import {mkdir,stat} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
const output=join(root,'android/store-assets')
await mkdir(output,{recursive:true})
const icon=join(output,'icone-512.png'),feature=join(output,'visuel-1024x500.png')
// Reuse the official icon and the original Imperium gallery, without inventing
// a game screen or adding a badge not present in the application.
await sharp(join(root,'public/outreciel-512.png')).resize(512,512).ensureAlpha().png().toFile(icon)
await sharp(join(root,'public/art/portail/v510/galerie-imperiale-1600.webp'))
  .resize(1024,500,{fit:'cover',position:'centre'}).removeAlpha().png().toFile(feature)
for(const [file,width,height,alpha] of [[icon,512,512,true],[feature,1024,500,false]]){
  const m=await sharp(file).metadata()
  if(m.width!==width||m.height!==height||m.format!=='png'||m.hasAlpha!==alpha)throw Error('Ressource graphique invalide : '+file)
}
if((await stat(icon)).size>1024*1024)throw Error('Icône trop volumineuse')
console.log('Icône RGBA 512×512 et visuel RGB 1024×500 vérifiés.')
