
import { auraEnabled, awardAura } from './aura'
import { notify, one, rows, type Db } from './db'
import { available, economyTest, latestCycle, personalAccount, post } from './economy-ledger'
import { foundingHouses, launchMode } from './feudal-v54'
import { accountLegalStatus } from './legal-access'

export const foundingTrialKey='manoeuvres-fondatrices/v1'
export const foundingTrialPath='/regie/guerres#manoeuvres-fondatrices'
export const foundingTrialTerms=Object.freeze({
  cycles:4,credits:40,vivres:12,alliages:10,nacre:4,passeurs:4,
  budget:20,personalCredits:20,personalAura:20,
})
export type FoundingTrial={firstCycle:number;lastCycle:number;registrar:string;pilot:string|null}
export async function foundingTrial(db:Db) {
  const operation=await one<{detail:FoundingTrial}>(db,'SELECT detail FROM eco_operations WHERE id=$1',[foundingTrialKey])
  return operation?.detail
}
export async function foundingTrialAt(db:Db,n:number) {
  if(!await economyTest(db)||await launchMode(db)==='public')return
  const trial=await foundingTrial(db)
  return trial&&n>=trial.firstCycle&&n<=trial.lastCycle?trial:undefined
}

// The ordinary initial grants remain intact. Top up once per player AND identity;
// no second grant on reactivation, house transfer, new identity or repeated opening.
export async function grantFoundingTestPlayer(db:Db,account:string,n?:number) {
  if(n===undefined) {
    const current=await latestCycle(db)
    if(!current?.trading)return false
    n=current.number
  }
  const trial=await foundingTrialAt(db,n!)
  if(!trial||!await auraEnabled(db))return false
  const target=await one<{person:string}>(db,`SELECT p.id person FROM people p JOIN accounts a ON a.id=p.account
    JOIN seats s ON s.account=a.id AND s.house=p.house
    JOIN houses h ON h.id=p.house AND h.state='historique'
    WHERE a.id=$1 AND a.verified AND NOT a.suspended AND a.kind IN ('player','test')
      AND p.state='actif' AND s.state='actif' AND p.house=ANY($2::text[])
      AND NOT EXISTS(SELECT 1 FROM aura_wallets w WHERE w.person=p.id AND w.closed_at IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=p.id)`,[account,foundingHouses])
  if(!target||await accountLegalStatus(db,account)!=='admis')return false
  const id='manoeuvres-fondatrices/joueur/'+account
  if(await one(db,`SELECT 1 FROM eco_operations WHERE id=$1 OR
    (kind='dotation-manoeuvres-joueur' AND detail->>'person'=$2)`,[id,target.person]))return false
  const owner=personalAccount(target.person)
  const credits=Math.max(0,foundingTrialTerms.personalCredits-await available(db,owner,'C'))
  const aura=Number((await one(db,"SELECT available FROM eco_positions WHERE owner=$1 AND resource='I' AND fief IS NULL",[owner]))?.available??0)
  const points=Math.max(0,foundingTrialTerms.personalAura-aura)
  await post(db,{id,cycle:n!,kind:'dotation-manoeuvres-joueur',label:'Dotation personnelle des manœuvres fondatrices',
    actor:trial.registrar,detail:{person:target.person,account,credits,points,minimumCredits:foundingTrialTerms.personalCredits,minimumAura:foundingTrialTerms.personalAura}},
    [{asset:'C',units:credits,from:'source:manoeuvres-fondatrices',to:owner}])
  if(points)await awardAura(db,target.person,points,'manoeuvres-fondatrices/'+account,'Dotation personnelle des manœuvres fondatrices',n!)
  await notify(db,account,'Dotation d’essai fondatrice : '+credits+' crédit(s) et '+points+' point(s) d’Aura ajoutés à vos avoirs. Cette dotation est unique.')
  return true
}
export async function grantFoundingTestPlayers(db:Db,n:number) {
  if(!await foundingTrialAt(db,n))return 0
  let count=0
  const candidates=await rows<{account:string}>(db,`SELECT p.account FROM people p JOIN accounts a ON a.id=p.account
    WHERE p.state='actif' AND p.house=ANY($1::text[]) AND a.verified AND NOT a.suspended AND a.kind IN ('player','test')
    ORDER BY p.id`,[foundingHouses])
  for(const candidate of candidates)if(await grantFoundingTestPlayer(db,candidate.account,n))count++
  return count
}
