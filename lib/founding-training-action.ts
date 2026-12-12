
import { permit, requireThat, type Actor, type Db, type Fields } from './db'
import { latestCycle, economyTest } from './economy-ledger'
import { forecast, staffEconomy } from './economy-cycle'
import { foundingTrialAt, grantFoundingTestPlayers } from './founding-test-grants'
import { prepareFoundingTrial } from './founding-training'

export async function foundingTrainingAction(db:Db,a:Actor,f:Fields) {
  await permit(db,a,'régie')
  requireThat(await economyTest(db),'campagne','Campagne d’essai requise.')
  if(f.operation==='ouvrir') {
    const n=await prepareFoundingTrial(db,a,f)
    if(n===undefined)return 'Manœuvres déjà initialisées. Aucun versement supplémentaire.'
    const preview=await forecast(db,n,'ouvrir')
    await staffEconomy(db,a,{operation:'ouvrir',cycle:String(n),empreinte:preview.hash})
    return 'Manœuvres fondatrices ouvertes : trésors, stocks, forces et dotations personnelles enregistrés.'
  }
  requireThat(f.operation==='joueurs','action','Action de Régie inconnue.')
  const cycle=await latestCycle(db)
  requireThat(cycle?.trading&&await foundingTrialAt(db,cycle.number),'cycle','Aucun cycle de manœuvres ouvert.')
  const n=await grantFoundingTestPlayers(db,cycle.number)
  return n+' dotation(s) personnelle(s) enregistrée(s). Aucune double attribution.'
}
