import { reviewRegistrationAddress } from './review-target'
import {claimActivation,remindPending} from './activation'
import {welcomeMail} from './welcome-prelaunch'
import { opening } from './prelaunch'
import { launchEnabled } from './feudal-v54'
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import nodemailer from 'nodemailer'
import { TOTP } from 'otpauth'
import { samePortalOrigin } from './portal-origin'
import { acceptLegalTerms, accountLegalStatus, legalDesk, legalRecipe, requireLegalForm } from './legal-access'
import {
  audit,
  field,
  one,
  pool,
  requireThat,
  safePath,
  transaction,
  type Actor,
  type Db,
  type Fields,
} from './db'

const derive = promisify(scrypt)
export const digest = (raw: string) => createHash('sha256').update(raw).digest('hex')
export const token = () => randomBytes(32).toString('base64url')
export const origin = () => new URL(process.env.APP_URL || 'http://localhost:3000').origin
export function portalOrigin(requestOrigin:string|null) {
  return samePortalOrigin(origin(),requestOrigin)
}
export const TERMS = 'pilote-2026-11'
export async function passwordHash(password: string) {
  requireThat(
    password.length >= 12 && password.length <= 200,
    'mot_de_passe',
    'Utilisez entre 12 et 200 caractères pour votre mot de passe.',
  )
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${((await derive(password, salt, 64)) as Buffer).toString('hex')}`
}
const dummy = '00000000000000000000000000000000:' + '00'.repeat(64)
export async function matches(password: string, stored: string) {
  const [salt, expected] = stored.split(':')
  return timingSafeEqual(
    (await derive(password.slice(0, 200), salt, 64)) as Buffer,
    Buffer.from(expected, 'hex'),
  )
}
export const invitationOnly = () => process.env.OUTRECIEL_INSCRIPTIONS_AUTORISEES === '1'

export function emailAddress(f: Fields) {
  const email = field(f, 'email', 254).toLowerCase()
  requireThat(
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),
    'email',
    'Indiquez une adresse électronique valide.',
  )
  return email
}
export async function limit(key: string, max: number, minutes: number) {
  const d = await one(
    pool(),
    `INSERT INTO throttle(key,since,hits) VALUES($1,now(),1)
    ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN throttle.since<now()-make_interval(mins=>$2) THEN 1 ELSE throttle.hits+1 END,
    since=CASE WHEN throttle.since<now()-make_interval(mins=>$2) THEN now() ELSE throttle.since END RETURNING hits`,
    [digest(key), minutes],
  )
  requireThat(d && d.hits <= max, 'fréquence', 'Trop de demandes. Réessayez dans quelques minutes.')
}
async function issue(db: Db, account: string, purpose: string) {
  const raw = token()
  await db.query('UPDATE tokens SET used=true WHERE account=$1 AND purpose=$2 AND NOT used', [
    account,
    purpose,
  ])
  await db.query(
    `INSERT INTO tokens(digest,account,purpose,expires) VALUES($1,$2,$3,now()+make_interval(mins=>$4))`,
    [digest(raw), account, purpose, purpose === 'verification' ? 1440 : 30],
  )
  return raw
}
export async function sendMail(to: string, subject: string, body: string, replyTo?:string, html?:string) {
  if (process.env.MAIL_MODE === 'file' && process.env.CAMPAIGN_KIND === 'test') {
    const dir = join(process.env.OUTREMONDES_LOCAL_DIR || '.local', 'courrier')
    await mkdir(dir, { recursive: true, mode: 0o700 })
    await writeFile(
      join(dir, `${Date.now()}-${randomBytes(5).toString('hex')}.json`),
      JSON.stringify({ to, subject, body, ...(html && {html}), ...(replyTo && {replyTo}) }, null, 2),
      { mode: 0o600 },
    )
    return
  }
  requireThat(
    process.env.SMTP_URL && process.env.MAIL_FROM,
    'courrier',
    'La messagerie doit être configurée. Vous pourrez demander un nouveau lien.',
  )
  const sent=await nodemailer
    .createTransport(process.env.SMTP_URL)
    .sendMail({ from: process.env.MAIL_FROM, to, subject, text: body, html, replyTo })
  requireThat(sent.accepted.some((address:string)=>address.toLowerCase()===to.toLowerCase()),'courrier','Le serveur de messagerie n’a pas accepté le message.')
}
export async function register(f: Fields) {
  const email = emailAddress(f),
    alias = field(f, 'pseudonyme', 60)
  if (legalRecipe()) requireLegalForm(f)
  else requireThat(f.conditions === 'oui', 'conditions', 'Lisez et acceptez les conditions de participation.')
  await limit('register:' + email, 5, 30)
  const hash = await passwordHash(f.password || '')
  const raw = await transaction(async (db) => {
    const gates=await opening(db,true)
    requireThat(gates.signup || email===reviewRegistrationAddress(),'inscriptions','Les nouvelles inscriptions sont suspendues.')
    if(gates.active)requireThat(f.discretion==='oui','discretion','Merci de confirmer les modalités du prélancement.')
    if (invitationOnly() && !await launchEnabled(db)) {
      requireThat(
        await one(db, 'SELECT 1 FROM approved_registrations WHERE email=$1', [email]),
        'inscription_sur_autorisation',
        'La Régie doit autoriser cette adresse avant l’inscription.',
      )
    }
    const next = safePath(f.suite),
      inv = next.match(/^\/invitation\/([\w-]{43})$/)
    const invitationDigest=inv ? digest(inv[1]) : null
    const canonical=invitationDigest && await one(db,`SELECT email,NOT revoked AND used_by IS NULL AND expires>now() AS available
      FROM invitations WHERE digest=$1 AND canonical_role IS NOT NULL`,[invitationDigest])
    requireThat(!canonical || canonical.available && canonical.email===email,'invitation',
      'Ce lien de casting est expiré ou réservé à une autre adresse.')
    const a = await one(
      db,
      `INSERT INTO accounts(email,alias,hash,terms,resume,resume_digest) VALUES($1,$2,$3,$4,$5,$6)
      ON CONFLICT(email) DO NOTHING RETURNING id`,
      [email, alias, hash, TERMS, inv ? '/invitation/reprise' : next, invitationDigest],
    )
    if (!a) return null
    if (legalRecipe()) await acceptLegalTerms(db,a.id,f,'inscription')
    if (invitationOnly() && !await launchEnabled(db)) await db.query('DELETE FROM approved_registrations WHERE email=$1', [email])
    return {token:await issue(db, a.id, 'verification'),prelaunch:gates.active}
  })
  if (!raw) return
  const link=origin()+'/confirmer-compte?jeton='+raw.token
  if(raw.prelaunch){
    const mail=welcomeMail(link)
    await sendMail(email,'Bienvenue dans Outreciel · Confirmez votre compte',mail.text,undefined,mail.html)
  }else await sendMail(email,'Confirmez votre compte Outreciel',link)
}
export async function askLink(f: Fields, purpose: 'verification' | 'reset') {
  const email = emailAddress(f)
  await limit(purpose + email, 4, 30)
  const raw = await transaction(async (db) => {
    const a = await one(db, 'SELECT * FROM accounts WHERE email=$1 AND NOT suspended', [email])
    if (!a || (purpose === 'verification' && a.verified)) return null
    return issue(db, a.id, purpose)
  })
  if (raw)
    await sendMail(
      email,
      purpose === 'reset' ? 'Choisir un nouveau mot de passe' : 'Confirmer votre compte',
      `${origin()}/${purpose === 'reset' ? 'nouveau-mot-de-passe' : 'confirmer-compte'}?jeton=${raw}`,
    )
}
export async function consume(f: Fields, purpose: 'verification' | 'reset') {
  const hash = purpose === 'reset' ? await passwordHash(f.password || '') : null
  return transaction(async (db) => {
    const t = await one(
      db,
      `UPDATE tokens SET used=true WHERE digest=$1 AND purpose=$2 AND NOT used AND expires>now() RETURNING account`,
      [digest(f.jeton || ''), purpose],
    )
    requireThat(t, 'lien_expiré', 'Ce lien a expiré ou a déjà servi. Demandez un nouveau lien.')
    if (hash) {
      await db.query('UPDATE accounts SET hash=$1 WHERE id=$2', [hash, t.account])
      await db.query('DELETE FROM sessions WHERE account=$1', [t.account])
    } else await db.query('UPDATE accounts SET verified=true WHERE id=$1', [t.account])
    await audit(db, t.account, purpose, t.account)
    return (await one(db, 'SELECT resume FROM accounts WHERE id=$1', [t.account]))!.resume as string
  })
}
export async function login(f: Fields) {
  const email = emailAddress(f)
  await limit('login:' + email, 15, 15)
  const a = await one(pool(), 'SELECT * FROM accounts WHERE email=$1', [email])
  const ok = await matches(f.password || '', a?.hash || dummy)
  requireThat(
    ok && a && !a.suspended,
    'connexion',
    'Les informations de connexion sont incorrectes ou le compte est indisponible.',
  )
  requireThat(
    a.verified,
    'non_vérifié',
    'Confirmez votre adresse électronique avant de vous connecter.',
  )
  return transaction(async (db) => {
    const live = await one<{
      id: string; email: string; resume: string; staff_provisioned: boolean
    }>(db, `SELECT id,email,resume,(otp_secret IS NOT NULL OR EXISTS (
        SELECT 1 FROM mandates WHERE account=$1 AND role='régie' AND scope=''
      )) AS staff_provisioned
      FROM accounts WHERE id=$1 AND verified AND NOT suspended AND hash=$2`, [a.id, a.hash])
    requireThat(live, 'connexion', 'Reconnectez-vous.')
    // Staff provisioning remains required. Each administrative operation checks its mandate.
    return openSession(db, live, live.staff_provisioned, f.suite)
  })
}

export async function consumeSecondFactor(
  db: Db,
  account: { id: string; otp_secret: string | null; last_otp: number | string | null },
  code = '',
) {
  const now = Date.now()
  requireThat(account.otp_secret, 'second_facteur', 'Le second facteur doit être configuré.')
  const totp = new TOTP({ secret: account.otp_secret })
  const delta = /^\d{6}$/.test(code) ? totp.validate({ token: code, window: 1, timestamp: now }) : null
  const counter = Math.floor(now / 30000) + (delta ?? 0)
  requireThat(
    delta !== null && counter > Number(account.last_otp || 0),
    'second_facteur',
    'Entrez un code récent de votre application d’authentification.',
  )
  await db.query('UPDATE accounts SET last_otp=$1 WHERE id=$2', [counter, account.id])
}

export async function openSession(
  db: Db,
  account: { id: string; email: string; resume: string },
  elevated: boolean,
  next?: string,
) {
  const raw = token()
  await db.query(
    "INSERT INTO sessions(digest,account,elevated,expires) VALUES($1,$2,$3,now()+interval '7 days')",
    [digest(raw), account.id, elevated],
  )
  await db.query('DELETE FROM throttle WHERE key=$1', [digest('login:' + account.email)])
  await db.query("UPDATE accounts SET resume='/accueil' WHERE id=$1", [account.id])
  const waiting = await one(db,`SELECT 1 FROM invitations i WHERE i.email=$1 AND i.canonical_role IS NOT NULL
    AND NOT i.revoked AND i.used_by IS NULL AND i.expires>now() AND NOT EXISTS(SELECT FROM people WHERE account=$2)`,[account.email,account.id])
  const requested=safePath(next && next !== '/accueil' ? next : account.resume)
  const modern=await launchEnabled(db)
  const activation=waiting||elevated&&requested.startsWith('/regie')?null:await claimActivation(db,account.id,modern)
  if(!waiting && !elevated) await remindPending(db,modern,account.id)
  const independent=modern&&requested==='/accueil'&&await one(db,'SELECT 1 FROM independent_players WHERE account=$1',[account.id])
  const dest = waiting ? '/accueil' : activation ?? (independent?'/jeu':requested)
  return { raw, dest: await accountLegalStatus(db,account.id)==='admis' ? dest :
    legalDesk+'?suite='+encodeURIComponent(dest) }
}
export async function identitySession(raw?: string): Promise<(Actor & { alias: string }) | null> {
  if (!raw) return null
  const a = await one(
    pool(),
    `SELECT a.id,a.alias,s.elevated FROM sessions s JOIN accounts a ON a.id=s.account
    WHERE s.digest=$1 AND s.expires>now() AND a.verified AND NOT a.suspended`,
    [digest(raw)],
  )
  return (a as (Actor & { alias: string }) | undefined) || null
}
export async function session(raw?: string): Promise<(Actor & { alias: string }) | null> {
  const a = await identitySession(raw)
  return a && await accountLegalStatus(pool(),a.id)==='admis' ? a : null
}
