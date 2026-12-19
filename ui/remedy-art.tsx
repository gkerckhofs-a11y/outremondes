import {codex} from '../lib/medical-codex'
export function RemedyArt({name}:{name:string}){
 const index=codex.findIndex(c=>c.cure===name)
 return !name||index<0?null:<img loading="lazy" src={'/art/medecine/remedes/'+(index+1)+'.webp'} width={120} height={120} alt={name} style={{borderRadius:8,verticalAlign:'middle',marginRight:12,maxWidth:'100%',height:'auto'}}/>
}
