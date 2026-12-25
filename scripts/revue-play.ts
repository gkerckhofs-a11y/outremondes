import {randomBytes,randomUUID} from 'node:crypto'
import {landFixture,amber} from '../tests/campagne-terrestre'
import {passwordHash,matches,TERMS} from '../lib/auth'
import {one,pool,transaction} from '../lib/db'

export const reviewHost = 'ep-sweet-mouse-bgc6tes8.c-9.eu-central-1.aws.neon.tech'
export const reviewOrigin = 'https://outreciel-revue--outreciel-revue-play.europe-west4.hosted.app'
export type ReviewCredentials = {email:string,password:string}

export function assertReviewTarget(env:Readonly<Record<string,string|undefined>> = process.env) {
  let db:URL
  try { db = new URL(env.DATABASE_URL || '') } catch { throw Error('Base de revue obligatoire.') }
  if (db.protocol!=='postgresql:' || db.hostname!==reviewHost || (db.port && db.port!=='5432') ||
      db.pathname!=='/outreciel_review' || !['require','verify-full'].includes(db.searchParams.get('sslmode')||'') ||
      env.APP_URL!==reviewOrigin || env.CAMPAIGN_KIND!=='test' || env.MAIL_MODE!=='file' ||
      env.SMTP_URL || env.OUTRECIEL_ORACLE_GEMINI!=='0')
    throw Error('Configuration refusée : seule la base indépendante de revue est autorisée.')
}

export function readReviewCredentials(raw:string|undefined):ReviewCredentials {
  let r:ReviewCredentials
  try { r=JSON.parse(raw||'') } catch { throw Error('Identifiants de revue manquants.') }
  if (!r || typeof r.email!=='string' || typeof r.password!=='string' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email) || r.email.length>254 ||
      r.password.length<20 || r.password.length>200)
    throw Error('Identifiants de revue invalides.')
  return {email:r.email.toLowerCase(),password:r.password}
}

// N'est exécuté qu'après le contrôle de l'endpoint de revue par le lanceur.
// La recette unitaire utilise exclusivement son PostgreSQL jetable local.
export async function seedReview(c:ReviewCredentials) {
  let db:URL
  try { db=new URL(process.env.DATABASE_URL||'') } catch { throw Error('Base de revue obligatoire.') }
  if (!(db.hostname===reviewHost && db.pathname==='/outreciel_review') && !(db.hostname==='127.0.0.1' && db.username==='pilote' && db.pathname==='/postgres'))
    throw Error('Amorçage refusé sur cette base.')
  if(process.env.CAMPAIGN_KIND!=='test'||!await one(pool(),"SELECT 1 FROM campaign WHERE kind='test'"))
    throw Error('Une campagne de test est obligatoire.')
  const existing=await one(pool(),"SELECT id,hash,verified,suspended,otp_secret FROM accounts WHERE email=$1",[c.email])
  if(existing) {
    if(!existing.verified || existing.suspended || existing.otp_secret || !await matches(c.password,existing.hash) ||
      await one(pool(),'SELECT 1 FROM mandates WHERE account=$1 AND role IN (\'régie\',\'comptes\',\'support\',\'modération\',\'canon\')',[existing.id]))
      throw Error('Le compte de revue existant ne correspond pas à la configuration.')
    return existing.id as string
  }
  // landFixture refuse toute base qui contient déjà un compte. Aucun reset automatique.
  const f=await landFixture()
  await transaction(async db=>{
    const pw=await passwordHash(c.password)
    // Les autres acteurs sont des personnages fictifs sans identifiants utilisables.
    // Ne jamais publier le mot de passe de la Régie, ni le provisionner.
    for(const a of [f.other,f.officer,f.deputy,f.member,f.staff]){
      await db.query('UPDATE accounts SET hash=$1,suspended=$2 WHERE id=$3',
        [await passwordHash(randomBytes(32).toString('base64url')),a.id===f.staff.id,a.id])
    }
    await db.query("UPDATE accounts SET email=$1,hash=$2,terms=$3,resume='/jeu' WHERE id=$4",[c.email,pw,TERMS,f.lord.id])
    await db.query("UPDATE houses SET open=true,listed=true WHERE id=$1",[amber])
    await db.query("UPDATE launch_v54 SET mode='fondateurs'")
    await db.query("INSERT INTO events(action,target) VALUES('campagne.prelancement','non-non')")
    await db.query("UPDATE people SET published=true WHERE id=$1",[f.lord.person])
    await db.query("INSERT INTO political_messages(id,author,recipient,title,body) VALUES($1,$2,$3,'Invitation au bal des étoiles','La Maison d’Opale serait honorée de vous accueillir à sa prochaine réception.')",[randomUUID(),f.other.id,f.lord.id])
    await db.query("INSERT INTO political_messages(id,author,forum,title,body) VALUES($1,$2,$3,'Une expédition vers les Verrières','Préparons ensemble la prochaine mission de notre Maison.')",[randomUUID(),f.member.id,amber])
  })
  return f.lord.id
}
