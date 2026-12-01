import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { TOTP, Secret } from 'otpauth'
import { historicalReferences } from './history'
import { catalogue } from './catalogue'
import { audit, one, requireThat, transaction, type Db } from './db'
import { passwordHash, TERMS } from './auth'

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
    for (const h of catalogue.houses)
      await db.query(
        `INSERT INTO houses(id,name,motto,description,arms,colors,state,mode,listed) VALUES($1,$2,$3,$4,$5,$6,'historique','Conservation',true) ON CONFLICT(id) DO NOTHING`,
        [h.id, h.name, h.motto, h.description, h.arms, h.colors],
      )
    for (const p of catalogue.planets)
      await db.query(
        'INSERT INTO fiefs(id,name,system_name) VALUES($1,$2,$3) ON CONFLICT(id) DO NOTHING',
        [p.id, p.name, p.system],
      )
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
      await db.query(
        "INSERT INTO reception_policies(fief,viable,reason) VALUES('ronce',true,'Profil du scénario de recette') ON CONFLICT DO NOTHING",
      )
      await db.query(
        "UPDATE fiefs SET kind='accueil' WHERE id='ronce' AND holder IS NULL AND kind='fermé'",
      )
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
export async function staff(email: string) {
  const uri = await transaction(async (db) => {
    const a = await one(
      db,
      'SELECT id,email,otp_secret FROM accounts WHERE email=$1 AND verified AND NOT suspended',
      [email.toLowerCase()],
    )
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
    await setStaff(db, a.id)
    await audit(db, a.id, 'exploitation.habiliter_régie', a.id)
    return otp.toString()
  })
  await mkdir(process.env.OUTREMONDES_LOCAL_DIR || '.local', { recursive: true, mode: 0o700 })
  await writeFile(
    join(process.env.OUTREMONDES_LOCAL_DIR || '.local', `activation-regie-${Date.now()}.txt`),
    uri,
    { mode: 0o600 },
  )
}
