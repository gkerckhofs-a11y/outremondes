import EmbeddedPostgres from 'embedded-postgres'
import type { Pool } from 'pg'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { randomBytes } from 'node:crypto'
export async function freePort() {
  const srv = createServer()
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r))
  const p = (srv.address() as { port: number }).port
  await new Promise<void>((r) => srv.close(() => r()))
  return p
}
// Pool.end() may resolve before the sockets finish closing. Wait for every
// removal before stopping the temporary server, including on assertion failures.
export async function closeTestPool(pool: Pool) {
  let remaining = pool.totalCount
  const closed = new Promise<void>((resolve) => {
    if (!remaining) return resolve()
    function onRemove() {
      if (--remaining === 0) {
        pool.off('remove', onRemove)
        resolve()
      }
    }
    pool.on('remove', onRemove)
  })
  await Promise.all([closed, pool.end()])
}
export async function startCluster() {
  const dir = await mkdtemp(join(tmpdir(), 'outremondes-pg-')),
    port = await freePort(),
    pw = randomBytes(16).toString('hex')
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    user: 'pilote',
    password: pw,
    port,
    persistent: true,
    authMethod: 'scram-sha-256',
    autoRehydrateSymlinks: true,
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1', '-c', 'unix_socket_directories='],
    onLog: () => {},
    onError: () => {},
  })
  try {
    await pg.initialise()
    await pg.start()
  } catch (e) {
    await rm(dir, { recursive: true, force: true })
    throw e
  }
  const url = `postgresql://pilote:${pw}@127.0.0.1:${port}/postgres`
  return {
    url,
    pg,
    stop: async () => {
      await pg.stop()
      await rm(dir, { recursive: true, force: true })
    },
  }
}
