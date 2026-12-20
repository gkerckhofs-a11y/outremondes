import {dailyDigest} from '../lib/nexus-inbox'
import {scheduleRecruitment,deliverRecruitment} from '../lib/recruitment-mail'
import {launchEnabled} from '../lib/feudal-v54'
import { installComplaintes } from '../lib/complaintes'
import { expireChoices } from '../lib/reservations'
import { settleNexus } from '../lib/nexus'
import { expireCommerce } from '../lib/comptoirs-contracts'
import { markOverdueLoans } from '../lib/comptoirs-patrimoine'
import { releaseScheduledSecrets } from '../lib/secrets'
import { expireCollective } from '../lib/comptoirs-collective'
import { expireCompanyFinance } from '../lib/comptoirs-financement'
import { migrate, seed, staff } from '../lib/setup'
import { historicalReferences } from '../lib/history'
import { checkCampaign, pool, transaction } from '../lib/db'
import { economyTest, latestCycle } from '../lib/economy-ledger'
import { expireCreditLetters } from '../lib/individual-credit'
import { expirePossessionTrades } from '../lib/possession-trade'
import { resolveCivilJourneys } from '../lib/civil-travel'
try {
  switch (process.argv[2]) {
    case 'expire':
      await checkCampaign()
      await transaction(async (db) => {
        console.log(await releaseScheduledSecrets(db), 'arrivages des Secrets libérés.')
        console.log(await expireCommerce(db), 'contrats ou dépôts-ventes échus réconciliés.')
        console.log(await expireCompanyFinance(db), 'contrats collectifs échus réconciliés.')
        console.log(await expireCollective(db), 'offres collectives échues réconciliées.')
        console.log(await markOverdueLoans(db), 'prêts en défaut enregistrés.')
        console.log(await settleNexus(db), 'minutes de stase réconciliées.')
        await scheduleRecruitment(db)
        console.log(await expireChoices(db), 'réservations échues libérées.')
        if (await economyTest(db)) {
          const cycle = await latestCycle(db)
          console.log(await resolveCivilJourneys(db, cycle && cycle.state !== 'publié' ? cycle.number : null), 'arrivées civiles enregistrées.')
          if (cycle && cycle.state !== 'publié') {
            console.log(await expireCreditLetters(db, cycle.number), 'lettres de crédit échues restituées.')
            console.log(await expirePossessionTrades(db, cycle.number), 'offres de possessions échues restituées.')
          }
        }
      })
      await deliverRecruitment()
      await dailyDigest()
      break
    case 'migrate':
      await migrate()
      console.log('Migrations et références appliquées.')
      break
    case 'reference':
      await transaction(async db => { await historicalReferences(db); await installComplaintes(db) })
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
