import {houseRoster,type HouseMember} from './house-board'
import {houseAdministrationMandate,houseCastingMandate,localMandates,foundingHouse} from './house-mandates'
import {launchEnabled} from './feudal-v54'
import {rows,type Actor,type Db} from './db'
import {economyTest,latestCycle} from './economy-ledger'
import {individualModule} from './individual-modules'
import {commandRight,warEnabled} from './war-command'
import {orbitalCycle} from './war-orbit'
import {credentialsDesk} from './diplomatic-credentials'

export function localOffices(members:HouseMember[]){
  return localMandates.map(role=>{
    const direct=members.filter(m=>m.roles.includes(role))
    const inherited=members.filter(m=>m.effective.includes(role)&&!m.roles.includes(role))
    const available=members.filter(m=>!m.effective.includes(role))
    return {role,direct,inherited,available}
  })
}

async function commands(db:Db,a:Actor,home:string,members:HouseMember[]){
  const cycle=await latestCycle(db)
  if(!cycle?.trading||!await warEnabled(db))return null
  const orbital=await orbitalCycle(db,cycle.number)
  const groups=await rows<{id:string;name:string;orbital:boolean}>(db,`
    SELECT g.id,coalesce(nullif(g.display_name,''),CASE WHEN g.orbital THEN 'Flottille' ELSE 'Légion' END) name,g.orbital
    FROM war_groups g WHERE g.house=$1 AND (g.place IS NOT NULL OR ($2 AND g.orbit IS NOT NULL))
    AND EXISTS(SELECT FROM war_units u WHERE u.army=g.id AND u.retired IS NULL) ORDER BY name,g.id`,[home,orbital])
  const people=new Map(members.map(p=>[p.account,p]))
  const assignments=await Promise.all(groups.map(async group=>{
    const right=await commandRight(db,a.id,group.id,cycle.number)
    if(!right||'loan' in right)return null
    return {...group,officer:people.get(right.officer),deputy:people.get(right.deputy),
      pending:Boolean(right.officer&&!people.has(right.officer)||right.deputy&&!people.has(right.deputy))}
  }))
  return {cycle:cycle.number,groups:groups.length,assignments:assignments.filter(x=>x!==null)}
}

export async function financeOffices(db:Db,manager:boolean,titular:boolean){
  const finance=manager&&await economyTest(db)
  return {finance,distributionOpen:Boolean(finance&&titular&&await individualModule(db,'distribution'))}
}

export async function government(db:Db,a:Actor,home:string){
  const roster=await houseRoster(db,a,home)
  const {members,manager}=roster
  const leader=members.find(p=>p.leader)
  const titular=leader?.account===a.id
  const administrators=members.filter(p=>p.effective.includes(houseAdministrationMandate))
  const casting=foundingHouse(home)&&await launchEnabled(db)?members.filter(p=>p.effective.includes(houseCastingMandate)):null
  const {finance,distributionOpen}=await financeOffices(db,manager,titular)
  const argentiers=finance?members.filter(p=>p.profession==='BANQUIER_COURTIER'):[]
  const fiscal=finance?argentiers.filter(p=>p.effective.includes('fiscalité')):null
  const distribution=distributionOpen
    ?await rows<{person:string}>(db,'SELECT person FROM individual_distribution_delegations WHERE house=$1 AND active',[home]):null
  const diplomacy=await credentialsDesk(db,a)
  return {...roster,leader,titular,administrators,casting,offices:localOffices(members),
    fiscal,argentiers,delegates:distribution?argentiers.filter(p=>distribution.some(d=>d.person===p.id)):null,
    military:titular?await commands(db,a,home,members):null,
    diplomats:diplomacy?.manage?diplomacy.letters.filter(c=>c.house===home&&c.status==='en vigueur')
      .map(c=>({id:c.id,name:c.holder_name,partner:c.partner_name})):null}
}
