import { effectiveMandatesSql, inheritedHouseMandates } from './house-mandates'
import pg, { type PoolClient, type QueryResultRow } from 'pg'

export type Db = Pick<PoolClient, 'query'>
const shared = globalThis as typeof globalThis & { outremondesDb?: pg.Pool }
export function pool() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL est requis.')
  return (shared.outremondesDb ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 12,
  }))
}
export async function rows<T extends QueryResultRow = QueryResultRow>(
  db: Db,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return (await db.query<T>(sql, params)).rows
}
export async function one<T extends QueryResultRow = QueryResultRow>(
  db: Db,
  sql: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  return (await rows<T>(db, sql, params))[0]
}
export async function transaction<T>(run: (db: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect()
  try {
    await client.query('BEGIN')
    // Serialize changes to the pilot campaign across workers. Readers see only committed states.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('outremondes:campaign:write'))")
    const value = await run(client)
    await client.query('COMMIT')
    return value
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}
export async function checkCampaign(db: Db = pool()) {
  const actual = await one(db, 'SELECT kind FROM campaign')
  if (!actual || actual.kind !== process.env.CAMPAIGN_KIND)
    throw new Error('La configuration de campagne ne correspond pas à la base.')
}
export class Refus extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
export function requireThat(condition: unknown, code: string, message: string): asserts condition {
  if (!condition) throw new Refus(code, message)
}
export async function audit(
  db: Db,
  actor: string | null,
  action: string,
  target: string,
  reason = '',
) {
  await db.query('INSERT INTO events(actor, action, target, reason) VALUES ($1,$2,$3,$4)', [
    actor,
    action,
    target,
    reason,
  ])
}
export async function notify(db: Db, account: string, body: string, ref?: {application:string}|{reception:string}) {
  await db.query('INSERT INTO notifications(account,body,application_ref,reception_ref) VALUES ($1,$2,$3,$4)',
    [account, body, ref && 'application' in ref ? ref.application : null, ref && 'reception' in ref ? ref.reception : null])
}
export type Actor = { id: string; elevated: boolean }
export async function allowed(db: Db, actor: Actor, role: string, scope = '') {
  if (['régie', 'support', 'modération', 'comptes', 'canon', 'finance', 'assistance-achats', 'catalogue-marchand'].includes(role) && !actor.elevated)
    return false
  const source = scope && (role==='administration-maison' || (inheritedHouseMandates as readonly string[]).includes(role))
    ? effectiveMandatesSql : 'mandates'
  return !!(await one(db, `SELECT 1 FROM ${source} rights WHERE account=$1 AND role=$2 AND scope=$3`, [
    actor.id,
    role,
    scope,
  ]))
}
export async function permit(db: Db, actor: Actor, role: string, scope = '') {
  requireThat(
    await allowed(db, actor, role, scope),
    'mandat_absent',
    'Cette action demande un mandat en cours de validité.',
  )
}
export async function player(db: Db, actor: Actor) {
  const account = await one(
    db,
    'SELECT id,alias,kind,verified,suspended FROM accounts WHERE id=$1',
    [actor.id],
  )
  requireThat(
    account?.verified && !account.suspended,
    'compte_indisponible',
    'Un compte vérifié et autorisé est nécessaire.',
  )
  return account
}
export type Fields = Record<string, string>
export function field(f: Fields, key: string, max = 1000, required = true) {
  const value = (f[key] || '').trim()
  requireThat(
    (!required || value.length > 0) && value.length <= max,
    'champ_invalide',
    `Vérifiez le champ « ${key} » (maximum ${max} caractères).`,
  )
  return value
}
export function version(f: Fields) {
  const n = Number(f.revision)
  requireThat(
    Number.isSafeInteger(n) && n > 0,
    'revision_invalide',
    'Rechargez la version du dossier.',
  )
  return n
}
export function safePath(raw?: string | null) {
  if (
    !raw ||
    raw.length > 1024 ||
    !/^\/(?:accueil|maisons|invitation|fondation|personnage|personnages|jeu|regie|aide|contact|decouvrir|carte|institutions|rencontres|regles|gazette|actualite|casting|atlas|bibliotheque|recrutement|compte|possessions\/q)(?:[/?#]|$)/u.test(
      raw,
    ) ||
    /[\\\x00-\x1f]/.test(raw)
  )
    return '/accueil'
  return raw
}
