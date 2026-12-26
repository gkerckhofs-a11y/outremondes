import { readdir, readFile, lstat } from 'node:fs/promises'
import { join } from 'node:path'
import { sendMail } from './auth'
import { requireThat, type Actor, type Db } from './db'
import { reviewRegistrationAddress } from './review-target'
import { reviewPersonas, reviewRecipient } from './review-personas'

export const reviewPath='/compte/revue'
type ReviewMessage={subject:string;body:string;date:string;link?:string}
export async function reviewMailbox(db:Db,a:Actor):Promise<ReviewMessage[]> {
  const email=await reviewRecipient(db,a)
  requireThat(email,'revue','Courrier de revue indisponible.')
  return readMailbox(email,false)
}

export async function reviewRegistrationMailbox(db:Db,a:Actor){
  const email=await reviewRecipient(db,a),address=reviewRegistrationAddress()
  if(!email || !address || reviewPersonas.some(p=>p.account===a.id))return
  return {address,messages:await readMailbox(address,true)}
}

async function readMailbox(email:string,disposable:boolean):Promise<ReviewMessage[]> {
  const dir=join(process.env.OUTREMONDES_LOCAL_DIR || '.local','courrier')
  let files:string[]
  try { files=await readdir(dir) } catch { return [] }
  // Aucun accès à un fichier demandé par l'utilisateur, pas d'HTML interprété.
  // Les liens de récupération/confirmation ne sont pas remis au réviseur :
  // le compte partagé doit rester réutilisable pour l'examen.
  const messages:ReviewMessage[]=[]
  for(const name of files.filter(n=>/^\d+-[a-f0-9]{10}\.json$/.test(n)).sort().reverse().slice(0,200)){
    try{
      const path=join(dir,name)
      const info=await lstat(path)
      if(!info.isFile() || info.size>100_000)continue
      const m=JSON.parse(await readFile(path,'utf8')) as Record<string,unknown>
      if(m.to!==email || typeof m.subject!=='string' || typeof m.body!=='string')continue
      const sensitive=/mot de passe|confirmez|confirmation|activation|invitation|connexion/i.test(m.subject)
      const scrub=(s:string)=>s.replace(/https?:\/\/[^\s<>]+/giu,'[lien masqué en simulation]').replace(/[\w-]{43,}/gu,'[référence masquée]')
      const link=disposable && sensitive ? (m.body.match(/https?:\/\/[^\s<>]+/giu)||[]).find(candidate=>{
        try{
          const url=new URL(candidate),token=url.searchParams.get('jeton')
          return url.origin===new URL(process.env.APP_URL!).origin && !url.username && !url.password &&
            ['/confirmer-compte','/nouveau-mot-de-passe'].includes(url.pathname) &&
            Boolean(token && /^[\w-]{43}$/.test(token)) && [...url.searchParams.keys()].length===1
        }catch{return false}
      }) : undefined
      messages.push({subject:scrub(m.subject).slice(0,200),body:sensitive && !disposable ?
        'Courriel de compte simulé. Le lien confidentiel est masqué pour préserver le compte de démonstration partagé.' : scrub(m.body).slice(0,4000),
        date:new Date(Number(name.split('-')[0])).toISOString(),...(link?{link}:{})})
      if(messages.length>=12)break
    }catch{/* fichier temporaire absent ou invalide */}
  }
  return messages
}
export async function sendReviewExample(db:Db,a:Actor){
  const email=await reviewRecipient(db,a)
  requireThat(email,'revue','Courrier de revue indisponible.')
  await sendMail(email,'Message de démonstration Outreciel','Votre courrier de démonstration a été généré par le transport local. Aucun message électronique réel n’a été envoyé.')
}
