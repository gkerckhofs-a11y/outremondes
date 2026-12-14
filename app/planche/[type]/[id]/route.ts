import sharp from 'sharp'
import { open } from 'node:fs/promises'
import { NextRequest } from 'next/server'
import { pool, allowed } from '../../../../lib/db'
import { session } from '../../../../lib/auth'
import { publicWorlds, chartedWorlds, approvedSystems } from '../../../../lib/atlas'
import orbits from '../../../../data/atlas/index.json'
import landscapes from '../../../../data/paysages/index.json'

export const dynamic='force-dynamic'
type Pack = Record<string,[string,number,number]>
export async function GET(req:NextRequest,{params}:{params:Promise<{type:string;id:string}>}) {
  const {type,id}=await params
  const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
  const missing=()=>new Response(null,{status:404,headers})
  if(!['p','s','paysage'].includes(type)) return missing()
  const db=pool(),surface=type==='paysage'
  if(surface) {
    const world=(await chartedWorlds(db,id))[0]
    if(!world) return missing()
    if(world.publishedImage) return new Response(null,{status:307,headers:{...headers,Location:'/media/'+world.publishedImage}})
    if(world.noticeOnly || !Object.hasOwn(landscapes,id)) return new Response(null,{status:307,headers:{...headers,Location:'/art/fresques/terrasses-du-fief.webp'}})
  }
  const key=surface?id:type+'/'+id
  const index=(surface?landscapes:orbits) as unknown as Pack
  if(!Object.hasOwn(index,key)) return missing()
  if(!surface) {
    let visible=type==='s'?(await approvedSystems(db)).includes(id):(await publicWorlds(db,id))[0]?.art
    if(!visible) {
      const actor=await session(req.cookies.get('om_session')?.value)
      visible=!!actor && await allowed(db,actor,'régie')
    }
    if(!visible) return missing()
  }
  const [pack,start,length]=index[key]
  const file=await open('data/'+(surface?'paysages':'atlas')+'/'+pack+'.pack','r')
  try {
    const bytes=Buffer.alloc(length)
    const {bytesRead}=await file.read(bytes,0,length,start)
    if(bytesRead!==length) throw Error('Planche incomplète')
    const width=surface||type==='p'?Number(req.nextUrl.searchParams.get('largeur')):0
    const image=[250,500,320,640].includes(width)?await sharp(bytes).resize({width,withoutEnlargement:true}).webp({quality:86}).toBuffer():bytes
    return new Response(new Uint8Array(image),{headers:{...headers,'Content-Type':'image/webp'}})
  } finally { await file.close() }
}
