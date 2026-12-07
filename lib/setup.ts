import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { TOTP, Secret } from 'otpauth'
import { installComplaintes } from './complaintes'
import { historicalReferences } from './history'
import { installWelcome, seedAtlasReview } from './welcome-catalogue'
import { catalogue } from './catalogue'
import { audit, one, requireThat, transaction, type Db } from './db'
import { passwordHash, TERMS } from './auth'

export const ducalMigration = '047-fiefs-ducaux.sql'
export const ducalFiefs = catalogue.houses.map(h => ({
  id: catalogue.planets.find(p => p.name === h.home)!.id,
  house: h.id,
}))

export async function installReferenceWorlds(db: Db) {
  const hasDucalTitles = await one(db,'SELECT 1 FROM migrations WHERE name=$1',[ducalMigration])
  for (const h of catalogue.houses)
    await db.query(
      `INSERT INTO houses(id,name,motto,description,arms,colors,state,mode,listed) VALUES($1,$2,$3,$4,$5,$6,'historique','Conservation',true) ON CONFLICT(id) DO NOTHING`,
      [h.id, h.name, h.motto, h.description, h.arms, h.colors],
    )
  for (const p of catalogue.planets) {
    const ducalHouse = hasDucalTitles ? ducalFiefs.find(f => f.id === p.id)?.house ?? null : null
    await db.query(
      'INSERT INTO fiefs(id,name,system_name,holder,ancestral,controller) VALUES($1,$2,$3,$4,$4,$4) ON CONFLICT(id) DO NOTHING',
      [p.id, p.name, p.system, ducalHouse],
    )
  }
}
export async function migrate() {
  const kind = process.env.CAMPAIGN_KIND
  requireThat(kind === 'test' || kind === 'production', 'campagne', 'Définissez CAMPAIGN_KIND.')
  await transaction(async (db) => {
    await db.query(
      'CREATE TABLE IF NOT EXISTS migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())',
    )
    const dir = join(process.cwd(), 'migrations')
    for (const name of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
      if (await one(db, 'SELECT 1 FROM migrations WHERE name=$1', [name])) continue
      await db.query(await readFile(join(dir, name), 'utf8'))
      await db.query('INSERT INTO migrations(name) VALUES($1)', [name])
    }
    await db.query('INSERT INTO campaign(kind) VALUES($1) ON CONFLICT DO NOTHING', [kind])
    requireThat(
      (await one(db, 'SELECT kind FROM campaign'))?.kind === kind,
      'campagne',
      'Cette base appartient à un autre environnement.',
    )
    await installReferenceWorlds(db)
    await installWelcome(db)
  })
}
export async function setStaff(db: Db, id: string) {
  for (const role of ['régie', 'modération', 'support', 'comptes', 'canon'])
    await db.query('INSERT INTO mandates(account,role) VALUES($1,$2) ON CONFLICT DO NOTHING', [
      id,
      role,
    ])
  for (const scope of ['arts', 'archives', 'sciences', 'rédaction'])
    await db.query(
      "INSERT INTO mandates(account,role,scope) VALUES($1,'éditer',$2) ON CONFLICT DO NOTHING",
      [id, scope],
    )
}
export async function seed() {
  const entries = await transaction(async (db) => {
    requireThat(
      process.env.CAMPAIGN_KIND === 'test' &&
        (await one(db, 'SELECT kind FROM campaign'))?.kind === 'test',
      'campagne',
      'Le jeu de démonstration requiert une base de test.',
    )
    await historicalReferences(db)
    await installComplaintes(db)
    await seedAtlasReview(db)
    const newAccounts = []
    for (const id of [
      'solo',
      'fondateur',
      'compagnon1',
      'compagnon2',
      'compagnon3',
      'compagnon4',
      'compagnon5',
      'recruteur',
      'regie',
    ]) {
      const email = id + '@outremondes.test'
      if (await one(db, 'SELECT 1 FROM accounts WHERE email=$1', [email])) continue
      const pw = randomBytes(18).toString('base64url'),
        otp = id === 'regie' ? new Secret({ size: 20 }).base32 : null
      const a = await one(
        db,
        `INSERT INTO accounts(email,alias,hash,verified,kind,terms,otp_secret) VALUES($1,$2,$3,true,'test',$4,$5) RETURNING id`,
        [email, id, await passwordHash(pw), TERMS, otp],
      )
      if (id === 'regie') await setStaff(db, a!.id)
      if (id === 'recruteur')
        for (const role of ['recruter', 'hommage'])
          await db.query('INSERT INTO mandates(account,role,scope) VALUES($1,$2,$3)', [
            a!.id,
            role,
            'valdrenn',
          ])
      newAccounts.push({ email, password: pw, otp })
    }
    if (newAccounts.length) {
      await db.query("UPDATE houses SET open=true WHERE id='valdrenn'")
    }
    return newAccounts
  })
  if (entries.length) {
    await mkdir(process.env.OUTREMONDES_LOCAL_DIR || '.local', { recursive: true, mode: 0o700 })
    await writeFile(
      join(process.env.OUTREMONDES_LOCAL_DIR || '.local', `comptes-test-${Date.now()}.json`),
      JSON.stringify(entries, null, 2),
      { mode: 0o600 },
    )
  }
  return entries.length
}
export async function staff(email: string, commercialRole?: string) {
  if (commercialRole)
    requireThat(
      ['finance', 'assistance-achats', 'catalogue-marchand'].includes(commercialRole),
      'mandat',
      'Rôle commercial inconnu.',
    )
  const uri = await transaction(async (db) => {
    const a = await one(
      db,
      'SELECT id,email,otp_secret,kind FROM accounts WHERE email=$1 AND verified AND NOT suspended',
      [email.toLowerCase()],
    )
    if (commercialRole) {
      requireThat(
        process.env.CAMPAIGN_KIND === 'test' &&
          a?.kind === 'test' &&
          (await one(db, "SELECT 1 FROM campaign WHERE kind='test'")),
        'essai',
        'Un compte fictif vérifié de la campagne de recette est requis.',
      )
      await db.query('INSERT INTO mandates(account,role) VALUES($1,$2) ON CONFLICT DO NOTHING', [
        a.id,
        commercialRole,
      ])
      await db.query('INSERT INTO pass_admin_log(actor,operation,source) VALUES($1,$2,$3)', [
        a.id,
        'habilitation',
        commercialRole,
      ])
      if (a.otp_secret) return null
    }
    requireThat(
      a && !a.otp_secret,
      'compte',
      'Compte vérifié requis, sans second facteur déjà initialisé.',
    )
    const otp = new TOTP({
      issuer: 'Outreciel',
      label: a.email,
      secret: new Secret({ size: 20 }),
    })
    await db.query('UPDATE accounts SET otp_secret=$2 WHERE id=$1', [a.id, otp.secret.base32])
    await db.query('DELETE FROM sessions WHERE account=$1', [a.id])
    if (!commercialRole) {
      await setStaff(db, a.id)
      await audit(db, a.id, 'exploitation.habiliter_régie', a.id)
    }
    return otp.toString()
  })
  if (!uri) return
  await mkdir(process.env.OUTREMONDES_LOCAL_DIR || '.local', { recursive: true, mode: 0o700 })
  await writeFile(
    join(process.env.OUTREMONDES_LOCAL_DIR || '.local', `activation-regie-${Date.now()}.txt`),
    uri,
    { mode: 0o600 },
  )
}
