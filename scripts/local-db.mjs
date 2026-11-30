import EmbeddedPostgres from 'embedded-postgres'
import { existsSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const directory = resolve('.local/postgres')
mkdirSync(directory, { recursive: true, mode: 0o700 })
const database = new EmbeddedPostgres({
  databaseDir: directory,
  port: 55432,
  user: 'outremondes',
  password: 'local-only',
  authMethod: 'scram-sha-256',
  persistent: true,
  autoRehydrateSymlinks: true,
  postgresFlags: ['-c', 'listen_addresses=127.0.0.1', '-c', 'unix_socket_directories='],
})
if (!existsSync(resolve(directory, 'PG_VERSION'))) await database.initialise()
await database.start()
console.log('PostgreSQL de test écoute sur 127.0.0.1:55432.')
for (const signal of ['SIGINT', 'SIGTERM'])
  process.once(signal, async () => {
    await database.stop()
    process.exit(0)
  })
await new Promise(() => {})
