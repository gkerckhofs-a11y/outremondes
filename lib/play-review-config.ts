// The production pilot also uses CAMPAIGN_KIND=test. Never rely on that flag alone.
// This endpoint belongs to the new, empty, dedicated Neon project plain-surf-03381218.
export const reviewDatabase = 'outreciel_review'
export const reviewRole = 'outreciel_review_owner'
export const reviewHost = 'ep-sweet-mouse-bgc6tes8.c-9.eu-central-1.aws.neon.tech'
export const reviewLogin = 'revue-google-play@outremondes.test'
export const reviewMarker = 'outreciel-google-play-isolated-v1'
export function reviewMode(env: Record<string,string|undefined> = process.env) {
  return env.OUTRECIEL_PLAY_REVIEW_MODE === '1'
}
export function assertReviewConfiguration(env: Record<string,string|undefined> = process.env) {
  if (!reviewMode(env) || env.CAMPAIGN_KIND !== 'test' || env.MAIL_MODE !== 'file' || (env.SMTP_URL || env.SMTP_HOST || env.SMTP_PASSWORD) || env.OUTRECIEL_ORACLE_GEMINI === '1')
    throw new Error('Revue Play : configuration isolée, sans SMTP ni IA externe, obligatoire.')
  let db: URL, app: URL
  try { db = new URL(env.DATABASE_URL || ''); app = new URL(env.APP_URL || '') }
  catch { throw new Error('Revue Play : URL de base et adresse HTTPS dédiées obligatoires.') }
  const allowedHosts = [reviewHost] // Direct connection: startup uses a session advisory lock.
  if (!['postgres:', 'postgresql:'].includes(db.protocol) || !allowedHosts.includes(db.hostname) ||
      db.pathname !== '/' + reviewDatabase || db.username !== reviewRole || !db.password ||
      db.searchParams.get('sslmode') !== 'require')
    throw new Error('Revue Play : la connexion ne désigne pas le projet Neon fictif dédié.')
  if (app.protocol !== 'https:' || app.username || app.password || app.port || app.pathname !== '/' || app.search || app.hash ||
      !env.OUTRECIEL_REVIEW_HOST || env.OUTRECIEL_REVIEW_HOST.endsWith('.invalid') || app.hostname !== env.OUTRECIEL_REVIEW_HOST ||
      ['outreciel.be','www.outreciel.be','outreciel-lot1--outreciel-4dd0d.europe-west4.hosted.app'].includes(app.hostname))
    throw new Error('Revue Play : hôte HTTPS distinct de la production requis.')
  if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(env.OUTRECIEL_PLAY_REVIEW_HASH || ''))
    throw new Error('Revue Play : empreinte du mot de passe de démonstration requise.')
  return {hash: env.OUTRECIEL_PLAY_REVIEW_HASH!}
}
