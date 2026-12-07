import { getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { consumeSecondFactor, limit, openSession } from './auth'
import { audit, field, one, requireThat, safePath, transaction, type Fields } from './db'
import { googleStaffConfig } from './google-staff-config'

const genericError = 'Utilisez le compte Google associé à votre accès Régie.'

export async function googleStaffLogin(fields: Fields) {
  const config = googleStaffConfig()
  requireThat(config, 'accès', 'La connexion Google est indisponible.')
  const rawIdToken = field(fields, 'credential', 8192)
  const app = getApps().find(candidate => candidate.name === 'outreciel-google')
    ?? initializeApp({ projectId: config.projectId }, 'outreciel-google')
  const identity = await getAuth(app).verifyIdToken(rawIdToken).catch(() => null)
  const subject = identity?.firebase.identities['google.com']?.[0]
  const email = identity?.email?.toLowerCase()
  const age = identity ? Date.now() / 1000 - identity.auth_time : Infinity
  requireThat(
    identity?.firebase.sign_in_provider === 'google.com' &&
    identity.email_verified && email?.endsWith('@gmail.com') &&
    typeof subject === 'string' && subject.length > 0 && age >= -30 && age <= 300,
    'accès',
    genericError,
  )

  await limit('google-staff:' + email, 10, 15)
  const next = safePath(fields.suite)
  return transaction(async db => {
    const account = await one<{
      id: string; email: string; resume: string; otp_secret: string | null
      last_otp: number | string | null; google_subject: string | null
    }>(db, `
      SELECT a.id, a.email, a.resume, a.otp_secret, a.last_otp, a.google_subject
      FROM accounts a
      WHERE a.email=$1 AND a.verified AND NOT a.suspended
        AND EXISTS(SELECT FROM mandates m WHERE m.account=a.id AND m.role='régie' AND m.scope='')
      FOR UPDATE OF a`, [email])
    requireThat(account && (!account.google_subject || account.google_subject === subject), 'accès', genericError)
    await consumeSecondFactor(db, account, fields.code)
    if (!account.google_subject) {
      await db.query('UPDATE accounts SET google_subject=$2 WHERE id=$1', [account.id, subject])
      await audit(db, account.id, 'connexion.google.lier', account.id)
    }
    return openSession(db, account, true, /^\/regie(?:[/?#]|$)/u.test(next) ? next : '/regie')
  })
}
