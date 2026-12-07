import { isIP } from 'node:net'
import { limit, sendMail } from './auth'
import { field, requireThat, type Fields } from './db'

export function contactMessage(f:Fields) {
  requireThat(!f.site,'contact','Le formulaire n’a pas pu être envoyé.')
  const name=field(f,'nom',80),subject=field(f,'objet',120),email=field(f,'email',254).toLowerCase()
  requireThat(!/[\r\n\x00]/.test(name+subject+email) && /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(email),
    'contact','Vérifiez le nom, l’objet et l’adresse de réponse.')
  return {name,subject,email,body:field(f,'message',4000)}
}

export async function sendPortalContact(headers:Headers, f:Fields) {
  const candidates=(headers.get('x-forwarded-for')??'').slice(-400).split(',').map(ip=>ip.trim()).filter(ip=>isIP(ip))
  await limit('portal-contact:ip:'+(candidates.at(-1)??'inconnue'),15,20)
  const {name,subject,email,body}=contactMessage(f)
  await limit('portal-contact:email:'+email,3,30)
  try {
    await sendMail('orga@outreciel.be','Contact Outreciel · '+subject,'Message de '+name+' <'+email+'>\n\n'+body,email)
  } catch {
    requireThat(false,'courrier','Le serveur de messagerie est indisponible. Réessayez plus tard.')
  }
}
