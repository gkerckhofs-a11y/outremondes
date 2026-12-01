import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import EmbeddedPostgres from 'embedded-postgres'
import { migrate, seed } from '../lib/setup'
import { pool } from '../lib/db'

if (
  process.env.OUTRECIEL_APERCU !== '1' ||
  process.env.DATABASE_URL ||
  !process.env.APP_URL
) {
  throw new Error(
    'Cet aperçu exige une base temporaire isolée et une adresse publique configurée.',
  )
}
const dir = await mkdtemp(join(tmpdir(), 'outreciel-apercu-'))
const password = randomBytes(32).toString('hex')
const databaseDir = join(dir, 'postgres')
await mkdir(databaseDir, { mode: 0o700 })
const db = new EmbeddedPostgres({
  databaseDir,
  port: 55432,
  user: 'apercu',
  password,
  authMethod: 'scram-sha-256',
  persistent: false,
  autoRehydrateSymlinks: true,
  postgresFlags: [
    '-c',
    'listen_addresses=127.0.0.1',
    '-c',
    'unix_socket_directories=',
    '-c',
    'shared_buffers=16MB',
  ],
  onLog: () => {},
})
Object.assign(process.env, {
  DATABASE_URL: `postgresql://apercu:${password}@127.0.0.1:55432/postgres`,
  CAMPAIGN_KIND: 'test',
  OUTREMONDES_LOCAL_DIR: dir,
  MAIL_MODE: 'file',
})
try {
  await db.initialise()
  await db.start()
  await migrate()
  await seed()
  await pool().end()
  const server = spawn(
    process.execPath,
    [
      'node_modules/next/dist/bin/next',
      'start',
      '-H',
      '0.0.0.0',
      '-p',
      process.env.PORT || '8080',
    ],
    { stdio: 'inherit' },
  )
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.once(signal, () => server.kill(signal))
  process.exitCode = await new Promise<number>((resolve, reject) => {
    server.once('error', reject)
    server.once('exit', (code, signal) => resolve(code ?? (signal ? 0 : 1)))
  })
} finally {
  await db.stop()
}
