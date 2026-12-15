import { yieldLabel } from './economy-rules'
import records from '../data/mondes-accueil.json'
import { catalogue } from './catalogue'
import { charges } from './figures'
import { type Db, one, requireThat } from './db'
export const profiles = ['Agricole', 'Industriel', 'Minier rare', 'Mixte'] as const
export const yields: Record<string, string> = Object.fromEntries(profiles.map(p => [p,yieldLabel(p)]))
export const normalizedName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]/g, '')
export const welcomeRecords = records
export function validateCatalogue(list = records) {
  const names = new Set(catalogue.planets.map((p) => normalizedName(p.name)))
  const ids = new Set(catalogue.planets.map((p) => p.id))
  const counts = new Map<string, number>()
  for (const p of list) {
    const home = catalogue.houses.find((h) => h.id === p.banner)?.home
    if (
      !home ||
      p.system !== home ||
      !p.route.includes(home) ||
      !profiles.some((v) => v === p.profile) ||
      !['ouvert', 'réserve'].includes(p.opening) ||
      ids.has(p.id) ||
      names.has(normalizedName(p.name)) ||
      p.figures.length !== 2 ||
      !p.figures.every((f) => charges.includes(f)) ||
      p.image !== p.id ||
      !p.alt ||
      ![p.geography, p.history, p.custom, p.dress, p.viability].every((t) => t.trim().length > 20)
    )
      throw Error('Notice d’accueil incohérente · ' + p.id)
    names.add(normalizedName(p.name))
    ids.add(p.id)
    const key = [p.banner, p.profile, p.opening].join('/')
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  for (const h of catalogue.houses)
    for (const profile of profiles)
      for (const [opening, expected] of [
        ['ouvert', 4],
        ['réserve', 1],
      ] as const)
        if (counts.get([h.id, profile, opening].join('/')) !== expected)
          throw Error('Répartition du catalogue invalide')
}
export async function installWelcome(db: Db) {
  validateCatalogue()
  // Older backups are restored on their original schema before the upgrade.
  const hasMarches = (await db.query("SELECT to_regclass('marches_places') IS NOT NULL AS installed")).rows[0].installed
  const check = await db.query(hasMarches ?
    `SELECT f.id,f.name,COALESCE(p.origin,f.system_name) AS system_name,w.banner,w.profile
     FROM fiefs f LEFT JOIN welcome_worlds w ON w.fief=f.id
     LEFT JOIN marches_places p ON p.world=f.id AND p.system_name=f.system_name` :
    `SELECT f.id,f.name,f.system_name,w.banner,w.profile
     FROM fiefs f LEFT JOIN welcome_worlds w ON w.fief=f.id`,
  )
  const exceptions = new Map(
    (
      await db.query(
        'SELECT DISTINCT ON(fief) fief,new_name FROM official_name_history ORDER BY fief,recorded_at DESC,id',
      )
    ).rows.map((r) => [r.fief, r.new_name]),
  )
  const existing = new Map(check.rows.map((r) => [normalizedName(r.name), r]))
  const ids = new Map(check.rows.map((r) => [r.id, r]))
  for (const p of records) {
    const name = existing.get(normalizedName(p.name)),
      id = ids.get(p.id)
    requireThat(
      (!name || name.id === p.id) &&
        (!id ||
          ((id.name === p.name || id.name === p.formerName || id.name === exceptions.get(id.id)) &&
            id.system_name === p.system &&
            id.banner === p.banner &&
            id.profile === p.profile)),
      'catalogue',
      'Identité officielle déjà utilisée · ' + p.name,
    )
  }
  const input = JSON.stringify(records)
  // Catalogue names may evolve. Preserve individual acts, publication decisions and reservations.
  await db.query(
    `UPDATE fiefs f SET name=j.name FROM jsonb_to_recordset($1) AS j(id text,name text,"formerName" text)
     WHERE f.id=j.id AND f.name=j."formerName" AND NOT EXISTS (SELECT FROM official_name_history WHERE fief=f.id)`,
    [input],
  )
  await db.query(
    `UPDATE welcome_worlds w SET content_version='1.2', record=w.record || jsonb_strip_nulls(jsonb_build_object(
        'name',f.name,'formerName',j."formerName", 'alt', CASE WHEN j."formerName" IS NOT NULL
          THEN replace(w.record->>'alt',j."formerName",f.name) ELSE w.record->>'alt' END))
     FROM jsonb_to_recordset($1) AS j(id text,name text,"formerName" text) JOIN fiefs f ON f.id=j.id
     WHERE w.fief=j.id AND w.content_version='1.1'`,
    [input],
  )
  await db.query(
    `INSERT INTO fiefs(id,name,system_name,kind) SELECT j->>'id',j->>'name',j->>'system','accueil' FROM jsonb_array_elements($1) j ON CONFLICT(id) DO NOTHING`,
    [input],
  )
  await db.query(
    `INSERT INTO reception_policies(fief,viable,official,reason) SELECT j->>'id',true,true,j->>'viability' FROM jsonb_array_elements($1) j ON CONFLICT DO NOTHING`,
    [input],
  )
  await db.query(
    `INSERT INTO welcome_worlds(fief,banner,profile,opening,record,content_version)
    SELECT j->>'id', j->>'banner',j->>'profile',j->>'opening',j,'1.2' FROM jsonb_array_elements($1) j ON CONFLICT DO NOTHING`,
    [input],
  )
}
// A local test fixture models an editorial acceptance. It is never a publication decision.
export async function seedAtlasReview(db: Db) {
  if ((await one(db, 'SELECT kind FROM campaign'))?.kind !== 'test')
    throw Error('Campagne de test requise')
  const ids = [
    ...catalogue.systems.map((s) => 's/' + s.id),
    ...catalogue.planets.map((p) => 'p/' + p.id),
    ...records.filter((p) => p.opening === 'ouvert').map((p) => 'p/' + p.id),
  ]
  const approved = await db.query(
    "INSERT INTO atlas_reviews(asset,approved,reason) SELECT x,true,'Fixture de recette locale · illustration à recevoir' FROM unnest($1::text[]) x ON CONFLICT DO NOTHING RETURNING asset",
    [ids],
  )
  await db.query(
    "UPDATE welcome_worlds SET published=true WHERE opening='ouvert' AND ('p/'||fief)=ANY($1::text[])",
    [approved.rows.map((r) => r.asset)],
  )
}
