import { createHmac } from 'node:crypto'
// Ce module est propre à la branche de revue. Aucun accès de démonstration
// n'est disponible en dehors de la base et de l'origine isolées.
export const reviewHost = 'ep-sweet-mouse-bgc6tes8.c-9.eu-central-1.aws.neon.tech'
export const reviewOrigin = 'https://outreciel-revue--outreciel-revue-play.europe-west4.hosted.app'
type Env = Readonly<Record<string,string|undefined>>
export function isReviewTarget(env:Env=process.env, local=false) {
  try {
    const db=new URL(env.DATABASE_URL || '')
    const safe=db.protocol==='postgresql:' && env.CAMPAIGN_KIND==='test' &&
      env.MAIL_MODE==='file' && !env.SMTP_URL && env.OUTRECIEL_ORACLE_GEMINI==='0'
    if (!safe) return false
    if (local) {
      const app=new URL(env.APP_URL || '')
      return env.OUTRECIEL_REVUE_LOCAL_TEST==='1' && db.hostname==='127.0.0.1' &&
        db.username==='pilote' && db.pathname==='/postgres' && app.protocol==='http:' &&
        app.hostname==='127.0.0.1'
    }
    return db.hostname===reviewHost && (!db.port || db.port==='5432') &&
      db.pathname==='/outreciel_review' && ['require','verify-full'].includes(db.searchParams.get('sslmode')||'') &&
      env.APP_URL===reviewOrigin
  } catch { return false }
}
export function reviewSimulation(env:Env=process.env) {
  return env.OUTRECIEL_REVUE_SIMULATION==='1' && (isReviewTarget(env) || isReviewTarget(env,true))
}
export const reviewModel = 'simulation-revue'

// Adresse fictive non devinable, réservée au parcours d'inscription et de
// récupération. Ne jamais utiliser un compte partagé pour ces opérations.
export function reviewRegistrationAddress(env:Env=process.env) {
  if(!reviewSimulation(env))return
  try {
    const c=JSON.parse(env.OUTRECIEL_REVUE_CREDENTIALS||'{}')
    if(typeof c.email!=='string' || typeof c.password!=='string' || c.password.length<20)return
    const id=createHmac('sha256',c.password).update('outreciel-revue-inscription:v1:'+c.email.toLowerCase()).digest('hex').slice(0,24)
    return 'revue-inscription-'+id+'@example.test'
  }catch{return}
}
