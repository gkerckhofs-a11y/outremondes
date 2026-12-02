import { sendMail, origin, digest, token, limit } from './auth'
import { field, one, pool, requireThat, type Fields } from './db'
export async function publicHelp(f: Fields) {
  const email = field(f, 'email', 254).toLowerCase()
  requireThat(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    'email',
    'Indiquez votre adresse de réponse.',
  )
  await limit('aide:' + email, 3, 60)
  const raw = token()
  await pool().query(
    'INSERT INTO public_support(email,subject,message,tracking) VALUES($1,$2,$3,$4)',
    [email, field(f, 'objet', 100), field(f, 'message', 2000), digest(raw)],
  )
  await sendMail(email, 'Suivre votre demande de régie', `${origin()}/aide?suivi=${raw}`)
}
export async function helpReply(raw: string) {
  return one(pool(), 'SELECT subject,message,reply FROM public_support WHERE tracking=$1', [
    digest(raw),
  ])
}
