import { readFile } from 'node:fs/promises'
import { checkCampaign, pool, transaction } from '../lib/db'
import {
  inspectDossiers,
  stageDossiers,
  type PublicDossier,
  type PrivateDossier,
} from '../lib/dynasty-import'

const [mode, publicPath, privatePath, ...extra] = process.argv.slice(2)
if (
  !['controler', 'audit', 'preparer', 'corriger'].includes(mode) ||
  !publicPath ||
  !privatePath ||
  extra.length !== (mode === 'corriger' ? 1 : 0)
)
  throw new Error(
    'Usage : dynasties:612 -- controler|audit|preparer|corriger public.json regie.json [empreinte du brouillon à remplacer]',
  )
const pub: PublicDossier = JSON.parse(await readFile(publicPath, 'utf8'))
const priv: PrivateDossier = JSON.parse(await readFile(privatePath, 'utf8'))
if (mode === 'controler')
  console.log(JSON.stringify(inspectDossiers(pub, priv), null, 2))
else {
  try {
    await checkCampaign()
    const result =
      mode === 'audit'
        ? await stageDossiers(pool(), pub, priv)
        : await transaction((db) =>
            stageDossiers(db, pub, priv, true, extra[0]),
          )
    console.log(JSON.stringify(result, null, 2))
  } finally {
    await pool().end()
  }
}
