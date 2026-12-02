import { expireChoices } from '../lib/reservations'
import { migrate, seed, staff } from '../lib/setup'
import { historicalReferences } from '../lib/history'
import { checkCampaign, pool, transaction } from '../lib/db'
try {
  switch (process.argv[2]) {
    case 'expire':
      await checkCampaign()
      console.log(await transaction(expireChoices), 'réservations échues libérées.')
      break
    case 'migrate':
      await migrate()
      console.log('Migrations et références appliquées.')
      break
    case 'reference':
      await transaction(historicalReferences)
      console.log('Lignages publics de référence importés.')
      break
    case 'seed':
      console.log(await seed(), 'comptes de test créés. Accès dans .local/.')
      break
    case 'commerce':
      if (!process.argv[4]) throw Error('Indiquez le rôle commercial d’essai.')
      await staff(process.argv[3] || '', process.argv[4])
      console.log('Mandat commercial d’essai enregistré.')
      break
    case 'staff':
      await staff(process.argv[3] || '')
      console.log('URI de configuration du second facteur enregistrée dans .local/.')
      break
    default:
      throw new Error('Commandes : migrate, seed ou staff <adresse vérifiée>')
  }
} finally {
  await pool().end()
}
