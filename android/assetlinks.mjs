// Ne génère jamais de fichier d'association à partir d'une empreinte fictive.
import {mkdir, writeFile} from 'node:fs/promises'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

export const PACKAGE = 'be.outreciel.app'
export function assetLinks(fingerprint) {
  const sha = fingerprint?.trim().toUpperCase()
  if (!sha || !/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(sha) || /^00(?::00){31}$/.test(sha)) {
    throw new Error('Empreinte SHA-256 du certificat de signature Play requise (32 octets séparés par des deux-points).')
  }
  return [{relation: ['delegate_permission/common.handle_all_urls'], target: {
    namespace: 'android_app', package_name: PACKAGE, sha256_cert_fingerprints: [sha],
  }}]
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const output = fileURLToPath(new URL('../public/.well-known/assetlinks.json', import.meta.url))
  const statements = assetLinks(process.argv[2])
  await mkdir(dirname(output), {recursive: true})
  await writeFile(output, JSON.stringify(statements, null, 2) + '\n', {flag: 'wx'})
  console.log('Association générée :', output, '— contrôler puis publier par PR.')
}
