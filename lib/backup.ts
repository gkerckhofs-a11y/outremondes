import pg from 'pg'
import { rows, one, requireThat } from './db'
const tables = [
  'accounts',
  'media',
  'houses',
  'mandates',
  'seats',
  'applications',
  'invitations',
  'homages',
  'people',
  'sheet_versions',
  'family',
  'fiefs',
  'acts',
  'titles',
  'grants',
  'notifications',
  'events',
  'support',
  'works',
  'editions',
  'editorial_notes',
  'canon_editions',
  'public_support',
] as const
export async function snapshot(db: pg.Pool) {
  const c = await db.connect()
  try {
    await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    const data: Record<string, unknown[]> = {}
    for (const t of tables)
      data[t] = (
        await rows(c, `SELECT to_jsonb(x) AS record FROM "${t}" x ORDER BY to_jsonb(x)::text`)
      ).map((x) => x.record)
    const migrations = (await rows(c, 'SELECT name FROM migrations ORDER BY name')).map(
      (x) => x.name,
    )
    const campaign = await one(c, 'SELECT kind,rules FROM campaign')
    await c.query('COMMIT')
    return { format: 1, campaign, migrations, data }
  } catch (e) {
    await c.query('ROLLBACK')
    throw e
  } finally {
    c.release()
  }
}
export async function restore(target: pg.Pool, copy: Awaited<ReturnType<typeof snapshot>>) {
  const c = await target.connect()
  try {
    await c.query('BEGIN')
    await c.query("SELECT pg_advisory_xact_lock(hashtext('outremondes:campaign:write'))")
    const kind = await one(c, 'SELECT kind,rules FROM campaign')
    requireThat(
      copy.format === 1 &&
        kind?.kind === copy.campaign?.kind &&
        kind?.rules === copy.campaign?.rules,
      'format',
      'La campagne et le format doivent correspondre.',
    )
    const schema = (await rows(c, 'SELECT name FROM migrations ORDER BY name')).map((x) => x.name)
    requireThat(
      JSON.stringify(schema) === JSON.stringify(copy.migrations),
      'schéma',
      'Les migrations doivent correspondre.',
    )
    for (const t of tables) {
      if (t === 'houses' || t === 'fiefs') continue
      requireThat(
        !(await one(c, `SELECT 1 FROM "${t}" LIMIT 1`)),
        'cible_non_vide',
        'La restauration requiert une base neuve, migrée et sans partie.',
      )
    }
    requireThat(
      !(await one(c, "SELECT 1 FROM houses WHERE state<>'historique' OR open")) &&
        !(await one(
          c,
          "SELECT 1 FROM fiefs WHERE holder IS NOT NULL OR reserved_for IS NOT NULL OR kind<>'fermé'",
        )),
      'cible_non_vide',
      'La base cible contient une configuration de jeu.',
    )
    await c.query('DELETE FROM fiefs')
    await c.query('DELETE FROM houses')
    for (const t of tables) {
      requireThat(Array.isArray(copy.data[t]), 'format', 'Table absente de la sauvegarde.')
      await c.query(
        `INSERT INTO "${t}" OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_recordset(NULL::"${t}",$1::jsonb)`,
        [JSON.stringify(copy.data[t])],
      )
    }
    await c.query(
      `SELECT setval(pg_get_serial_sequence('events','seq'),COALESCE(max(seq),1),max(seq) IS NOT NULL) FROM events`,
    )
    await c.query('COMMIT')
  } catch (e) {
    await c.query('ROLLBACK')
    throw e
  } finally {
    c.release()
  }
}
