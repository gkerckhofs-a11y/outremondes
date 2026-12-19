import {one,rows,permit,requireThat,audit,notify,type Actor,type Db,type Fields} from './db'
import {activeMember,authority,available,post,houseAccount,personalAccount} from './economy-ledger'
import {uuid} from './professional'

export async function reliefPatrols(db:Db,person:string,cycle:number){
 const zones=await rows(db,`SELECT DISTINCT r.world,g.orbit FROM college_doses d
 JOIN relief_calls r ON r.id=d.relief AND r.closed IS NULL AND r.cycle=$2
 JOIN relief_support s ON s.request=r.id AND s.escort
 JOIN war_groups g ON g.house=s.house AND g.orbital AND g.orbit IS NOT NULL
 JOIN war_units u ON u.army=g.id AND u.retired IS NULL
 WHERE d.owner=$1 AND d.used_at IS NULL
 AND EXISTS(SELECT FROM individual_cycle_modules WHERE module='orbite' AND cycle=$2)
 AND NOT EXISTS(SELECT FROM college_orders WHERE fleet=g.id AND cycle=$2 AND released IS NULL AND expires>now())`,[person,cycle])
 return (destination:string,route:string[])=>zones.some(z=>z.world===destination&&route.includes(z.orbit))
}

export async function supportAction(db:Db,a:Actor,f:Fields,cycle:number,id:string){
 const call=await one(db,'SELECT * FROM relief_calls WHERE id=$1 AND cycle=$2 FOR UPDATE',[id,cycle])
 requireThat(call,'appel','Appel introuvable.')
 const op=f.operation.slice('secours-maison-'.length)
 requireThat(!call.closed||op==='rembourser'||op==='decorer','appel','Cet appel est clos.')
 if(op==='decorer'){
  await permit(db,a,'régie')
  const winner=await one(db,`SELECT DISTINCT p.id,p.account FROM relief_deliveries d JOIN pro_players p ON p.id IN (d.courier,d.doctor)
   WHERE d.request=$1 AND p.id=$2 AND p.account IS NOT NULL`,[id,uuid(f.personne)])
  requireThat(winner,'service','Une remise attestée est nécessaire.')
  const medal=await one(db,'INSERT INTO relief_medals VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING person',[cycle,winner.id,id,a.id])
  requireThat(medal,'distinction','Ce personnage a déjà été décoré ce cycle.')
  await notify(db,winner.account,'Le Collège vous décerne la Médaille du Secours impérial.')
 }else if(op==='volontaire'||op==='retrait'){
  const p=await one(db,"SELECT id FROM pro_players WHERE account=$1 AND profession='MEDECIN'",[a.id])
  requireThat(p,'médecin','Seul un médecin peut se porter volontaire.')
  if(op==='volontaire')await db.query('INSERT INTO relief_volunteers VALUES($1,$2) ON CONFLICT DO NOTHING',[id,p.id])
  else await db.query('DELETE FROM relief_volunteers WHERE request=$1 AND doctor=$2',[id,p.id])
 }else{
  const m=await activeMember(db,a.id)
  requireThat(m&&(await authority(db,a,m.house)).manage,'mandat','Intendance de Maison requise.')
  if(op==='soutenir'){
   const lead=await one(db,"SELECT id,account FROM pro_players WHERE house=$1 AND id=$2 AND account IS NOT NULL",[m.house,uuid(f.personne)])
   requireThat(lead,'responsable','Choisissez un membre actif de votre Maison.')
   await db.query(`INSERT INTO relief_support(request,house,coordinator) VALUES($1,$2,$3)
    ON CONFLICT(request,house) DO UPDATE SET coordinator=excluded.coordinator`,[id,m.house,lead.id])
   await notify(db,lead.account,'Votre Maison vous confie la coordination d’un convoi. Consultez les appels du Collège dans votre carnet de santé.')
  }else if(op==='escorter'||op==='rappeler'){
   const result=await one(db,'UPDATE relief_support SET escort=$3 WHERE request=$1 AND house=$2 RETURNING house',[id,m.house,op==='escorter'])
   requireThat(result,'soutien','Engagez votre Maison avant de mobiliser ses patrouilles.')
  }else{
   requireThat(op==='rembourser','action','Action inconnue.')
   const d=await one(db,`SELECT l.courier,d.paid,p.account FROM relief_deliveries l JOIN college_doses d ON d.id=l.dose
    JOIN pro_players p ON p.id=l.courier AND p.house=l.sponsor
    WHERE l.request=$1 AND l.dose=$2 AND l.sponsor=$3 AND l.refunded_at IS NULL AND d.paid>0 AND p.account IS NOT NULL FOR UPDATE OF l`,[id,uuid(f.dose),m.house])
   requireThat(d&&String(d.paid)===f.prix,'reçu','Reçu indisponible ou montant différent.')
   const from=houseAccount(m.house)
   await db.query('SELECT id FROM houses WHERE id=$1 FOR UPDATE',[m.house])
   requireThat(await available(db,from,'C')>=d.paid,'solde','Crédits insuffisants.')
   await post(db,{id:'secours/'+f.dose,cycle,kind:'secours',actor:a.id,label:'Remboursement du convoi humanitaire',detail:{appel:id}},[{asset:'C',units:d.paid,from,to:personalAccount(d.courier)}])
   await db.query('UPDATE relief_deliveries SET refunded_at=now() WHERE dose=$1',[f.dose])
   await notify(db,d.account,'Votre Maison vous rembourse '+d.paid+' C pour une dose livrée au Collège.')
  }
 }
 await audit(db,a.id,f.operation,id)
}
