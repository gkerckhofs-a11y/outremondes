import { readFile, writeFile } from 'node:fs/promises'
import { pool } from '../lib/db'
import { snapshot, restore } from '../lib/backup'
const [mode, path] = process.argv.slice(2)
try {
  if (!path) throw new Error('Utilisation : npm run db:backup -- export|restore chemin.json')
  if (mode === 'export')
    await writeFile(path, JSON.stringify(await snapshot(pool())), { flag: 'wx', mode: 0o600 })
  else if (mode === 'restore') await restore(pool(), JSON.parse(await readFile(path, 'utf8')))
  else throw new Error('Opération inconnue')
  console.log('Opération terminée.')
} finally {
  await pool().end()
}
