import {rows,type Db,type Actor} from './db'
import {available,houseAccount} from './economy-ledger'
import {commandRight,warMap} from './war-command'
import {skillName} from './professional'
import type {DailyItem} from './daily-agenda'

export async function assignedTasks(db:Db,a:Actor):Promise<DailyItem[]>{
 const missions=await rows(db,`SELECT b.id,b.kind,b.content FROM house_board b JOIN pro_players p ON p.id=b.assigned AND p.house=b.house
   WHERE p.account=$1 AND b.kind IN ('mission','proposition') AND b.outcome IS NULL AND NOT EXISTS(SELECT FROM aura_death_recognitions WHERE person=p.id)`,[a.id])
 return missions.map(x=>({key:'mission-'+x.id,label:(x.kind==='proposition'?'Coordination · ':'Mission · ')+x.content.slice(0,90),href:'/jeu/ma-maison#registre-'+x.id}))
}

export async function responsibilities(db:Db,a:Actor,cycle?:number):Promise<DailyItem[]>{
 const items=await assignedTasks(db,a)
 if(!cycle)return items
 items.push(...await orderReminders(db,a,cycle))
 // A conservative warning for the current depot, not a forecast of orders or incoming convoys.
 const groups=await rows(db,`SELECT g.id,g.place,g.depot,g.house,count(*)::int units FROM war_groups g
   JOIN war_units u ON u.army=g.id AND u.retired IS NULL JOIN pro_players p ON p.house=g.house
   WHERE p.account=$1 AND g.place IS NOT NULL AND NOT g.orbital GROUP BY g.id`,[a.id])
 if(!groups.length)return items
 const map=await warMap(db,cycle)
 for(const g of groups){
   if(!await commandRight(db,a.id,g.id,cycle))continue
   const site=map.find(s=>s.id===g.place)
   const ration=site&&!site.protected&&site.holder===g.house&&site.controller===g.house&&['Industriel','Minier rare'].includes(site.profile||'')
   if(g.units-Number(!!ration)>await available(db,houseAccount(g.house),'V',g.depot))
     items.push({key:'vivres-'+g.id,label:'Vérifier les vivres de la garnison · '+site?.name,href:'/jeu/ma-maison?onglet=guerre'})
 }
 return items
}

// Les commandes civiles et celles des membres de Maison ont le même cycle de remise.
export async function orderReminders(db:Db,a:Actor,cycle:number,independent=false):Promise<DailyItem[]>{
 const contracts=await rows(db,`SELECT c.id,c.state,c.skill FROM pro_contracts c JOIN civil_players p ON p.account=$1
   WHERE (p.house IS NULL)=$3 AND c.cycle=$2 AND ((c.provider=p.id AND c.state IN ('proposée','signée') AND c.skill=ANY(p.skills)) OR (c.client=p.id AND c.state='livrée'))
   AND NOT EXISTS(SELECT FROM lineage_orders l WHERE l.contract=c.id)`,[a.id,cycle,independent])
 return contracts.map(c=>({key:'commande-'+c.id,href:'/jeu/professions?vue=commandes#commande-'+c.id,
   label:(c.state==='livrée'?'Confirmer la remise':c.state==='signée'?'Livrer la commande':'Examiner la commande')+' · '+skillName(c.skill)}))
}
