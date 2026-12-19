import {one,rows,requireThat,audit,type Actor,type Db,type Fields} from './db'
import {requireIndividualModule} from './individual-modules'
import {available,post,personalAccount} from './economy-ledger'
import {requireLocalPurchase} from './shop-location'
import {comptoirCatalogue,modelId} from './comptoirs-rules'
import {codex} from './medical-codex'
import {reservePossession,consumeWorkshopInput,possessionForOwner} from './possessions'
import {uuid} from './professional'

export const formulas=codex.filter(c=>c.cure).map(c=>{
 const item=comptoirCatalogue.find(x=>x.name===c.material&&x.number>=28&&x.number<=39)
 if(!item)throw Error('Composant du Codex inconnu · '+c.material)
 return {...c,model:modelId(item.number)}
})
export async function offers(db:Db){
 return rows(db,'SELECT * FROM college_stock ORDER BY cure')
}
export async function setOffer(db:Db,a:Actor,f:Fields){
 const price=Number(f.prix),stock=Number(f.stock),version=Number(f.version)
 requireThat(formulas.some(x=>x.cure===f.remede)&&/^\d+$/.test(f.stock)&&Number.isInteger(stock)&&stock<=100000&&Number.isInteger(price)&&price>=1&&price<=100000,'officine','Vérifiez le remède, le prix et la quantité.')
 const changed=version===0?await one(db,'INSERT INTO college_stock(cure,stock,price) VALUES($1,$2,$3) ON CONFLICT DO NOTHING RETURNING revision',[f.remede,stock,price]):
 await one(db,'UPDATE college_stock SET stock=$2,price=$3,revision=revision+1 WHERE cure=$1 AND revision=$4 RETURNING revision',[f.remede,stock,price,version])
 requireThat(changed,'version','Stock modifié. Rechargez la page.')
 await audit(db,a.id,'officine.stock',f.remede,stock+' × '+price+' C')
}
export async function buyDose(db:Db,a:Actor,person:string,f:Fields){
 const id=uuid(f.reference)
 requireThat(f.confirmation==='oui','devis','Confirmez le prix du remède.')
 const {cycle}=await requireIndividualModule(db,'possessions')
 await requireIndividualModule(db,'santé',cycle)
 await requireLocalPurchase(db,person,['grand-grimoire'])
 const row=await one(db,'SELECT * FROM college_stock WHERE cure=$1 FOR UPDATE',[f.remede])
 const prior=await one(db,'SELECT * FROM college_doses WHERE id=$1',[id])
 if(prior){
  requireThat(prior.owner===person&&prior.cure===f.remede&&prior.paid===Number(f.prix)&&!prior.source_item,'référence','Achat différent.')
  return
 }
 requireThat(row&&row.stock>0&&row.price===Number(f.prix)&&row.revision===Number(f.version),'version','Le prix ou le stock a changé.')
 const from=personalAccount(person)
 requireThat(await available(db,from,'C')>=row.price,'solde','Crédits insuffisants.')
 await post(db,{id:'officine/'+id,cycle,kind:'comptoir-v60-achat',actor:a.id,label:'Achat au Grand Grimoire',detail:{}},[{asset:'C',units:row.price,from,to:'imperium:comptoirs'}])
 await db.query('INSERT INTO college_doses(id,owner,cure,paid) VALUES($1,$2,$3,$4)',[id,person,row.cure,row.price])
 await db.query('UPDATE college_stock SET stock=stock-1,revision=revision+1 WHERE cure=$1',[row.cure])
}
export async function compound(db:Db,person:string,f:Fields){
 await requireIndividualModule(db,'possessions')
 const formula=formulas.find(x=>x.cure===f.remede)
 const hold={owner:person,item:uuid(f.objet),ref:uuid(f.id),quantity:1}
 await one(db,'SELECT id FROM possessions WHERE id=$1 AND owner=$2 FOR UPDATE',[hold.item,person])
 const item=await possessionForOwner(db,person,hold.item)
 requireThat(formula&&item?.canTransfer&&item.model===formula.model,'composant','Ce composant est indisponible ou inadapté.')
 const added=await one(db,'INSERT INTO college_doses(id,owner,cure,source_item,paid) VALUES($1,$2,$3,$4,0) ON CONFLICT DO NOTHING RETURNING id',[hold.ref,person,formula.cure,hold.item])
 requireThat(added,'version','Préparation déjà enregistrée.')
 await reservePossession(db,hold)
 await consumeWorkshopInput(db,hold)
}
const sealed=`EXISTS(SELECT FROM relief_calls r JOIN eco_cycles ec ON ec.number=r.cycle
 WHERE r.id=d.relief AND r.closed IS NULL AND ec.state='ouvert' AND now()>=ec.starts AND now()<ec.ends)`
export async function bag(db:Db,person:string){
 return rows(db,`SELECT d.*,done.dose IS NOT NULL AS donated,${sealed} OR coalesce(c.state='actif' AND c.until_at>now(),false) AS held FROM college_doses d LEFT JOIN relief_deliveries done ON done.dose=d.id LEFT JOIN health_cases c ON c.id=d.incident WHERE d.owner=$1 AND d.used_at IS NULL ORDER BY d.cure,d.created_at`,[person])
}
export async function releaseDose(db:Db,id:string){
 await db.query('UPDATE college_doses SET incident=NULL WHERE incident=$1 AND used_at IS NULL',[id])
}
export async function prescribe(db:Db,id:string,doctor:string,patient:string,choice:string){
 await releaseDose(db,id)
 if(!choice)return
 await requireIndividualModule(db,'santé')
 const scene=await one(db,'SELECT symptom,finding FROM health_cases WHERE id=$1',[id])
 const formula=formulas.find(c=>c.symptom===scene?.symptom&&c.finding===scene?.finding)
 requireThat(formula&&['patient','cabinet'].includes(choice),'remède','Cette scène ne correspond pas à une prescription du Codex.')
 const dose=await one(db,`SELECT d.id FROM college_doses d WHERE owner=$1 AND cure=$2 AND used_at IS NULL
 AND NOT ${sealed} AND NOT EXISTS(SELECT FROM health_cases h WHERE h.id=d.incident AND h.state='actif' AND h.until_at>now())
 ORDER BY created_at,id LIMIT 1 FOR UPDATE OF d SKIP LOCKED`,[choice==='patient'?patient:doctor,formula.cure])
 requireThat(dose,'remède','Aucune dose libre dans cette réserve.')
 await db.query('UPDATE college_doses SET incident=$2,relief=NULL WHERE id=$1',[dose.id,id])
}
