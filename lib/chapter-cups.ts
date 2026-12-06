import { one,rows,requireThat,type Db } from './db'
import { individualModule } from './individual-modules'
import { reservePossession,releasePossession,consumeWorkshopInput } from './possessions'

export async function availableCups(db:Db,person:string,n:number) {
  if(!await individualModule(db,'ateliers',n)||!await individualModule(db,'possessions',n))return []
  return rows(db,`SELECT p.id,r.name FROM possessions p JOIN craft_orders j ON j.result=p.id AND j.state='achevé'
    JOIN chapter_cup_recipes t ON (t.recipe,t.edition)=(j.recipe,j.edition)
    JOIN craft_recipes r ON (r.id,r.edition)=(j.recipe,j.edition)
    WHERE p.owner=$1 AND p.identified AND p.status='active' AND NOT EXISTS(SELECT FROM possession_reservations h WHERE h.item=p.id AND h.state='active')
    ORDER BY r.name,p.id`,[person])
}
export async function reserveCup(db:Db,communion:string,item:string,person:string,n:number){
  requireThat((await availableCups(db,person,n)).some(c=>c.id===item),'calice','Choisissez un calice préparé, libre et identifié dans votre inventaire.')
  await reservePossession(db,{ref:communion,item,owner:person,quantity:1})
  await db.query('INSERT INTO chapter_cups VALUES($1,$2)',[communion,item])
}
export async function settleCup(db:Db,communion:string,knight:string,accepted:boolean) {
  const cup=await one(db,'SELECT item FROM chapter_cups WHERE communion=$1',[communion])
  if(!cup)return
  const hold={ref:communion,item:cup.item,owner:knight,quantity:1}
  if(accepted)await consumeWorkshopInput(db,hold)
  else await releasePossession(db,hold)
}
