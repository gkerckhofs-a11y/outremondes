import { sendMail, origin, digest, token, limit } from './auth'
import { field, one, pool, transaction, requireThat, type Fields } from './db'
import {erasureSubject,requestPublicErasure,erasureReceipt} from './account-erasure'
export async function publicHelp(f: Fields) {
  const email = field(f, 'email', 254).toLowerCase()
  requireThat(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    'email',
    'Indiquez votre adresse de réponse.',
  )
  await limit('aide:' + email, 3, 60)
  const raw = token()
  await transaction(async db=>{
    const subject=field(f,'objet',100)
    const ticket=await one(db,'INSERT INTO public_support(email,subject,message,tracking) VALUES($1,$2,$3,$4) RETURNING id',[email,subject,field(f,'message',2000),digest(raw)])
    if(subject===erasureSubject)await requestPublicErasure(db,ticket!.id,digest(raw))
  })
  await sendMail(email, 'Suivre votre demande de régie', `${origin()}/aide?suivi=${raw}`)
}
export async function helpReply(raw: string) {
  const ticket=await one(pool(),'SELECT subject,message,reply FROM public_support WHERE tracking=$1',[digest(raw)])
  const receipt=await erasureReceipt(pool(),raw)
  return receipt?{...receipt,reply:receipt.reply+(ticket?.reply?' '+ticket.reply:'')}:ticket
}
