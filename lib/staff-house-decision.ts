import {allowed,audit,one,permit,requireThat,type Actor,type Db} from './db'
import {activeHouseMemberSql,houseAdministrationMandate,houseCastingMandate,isLocalMandate,foundingHouse} from './house-mandates'

// Les anciens formulaires de Régie passent aussi par ce contrôle.
export async function staffHouseDecision(db:Db,a:Actor,account:string,house:string,role:string,grant:boolean,reason:string){
  await permit(db,a,'régie')
  requireThat(isLocalMandate(role)||role===houseAdministrationMandate||role===houseCastingMandate&&foundingHouse(house),'mandat','Mandat de Maison invalide.')
  if(grant){
    requireThat(await one(db,activeHouseMemberSql,[account,house]),'personnage','Le compte doit être vérifié et son personnage actif dans la Maison sélectionnée.')
    if(await one(db,'SELECT FROM mandates WHERE account=$1 AND role=$2 AND scope=$3',[account,role,house]))return
    requireThat(!await allowed(db,{id:account,elevated:false},houseAdministrationMandate,house),'mandat','L’administration de la Maison inclut déjà ces droits.')
  }
  const changed=await db.query(grant
    ?'INSERT INTO mandates(account,role,scope) VALUES($1,$2,$3) ON CONFLICT DO NOTHING'
    :'DELETE FROM mandates WHERE account=$1 AND role=$2 AND scope=$3',[account,role,house])
  if(changed.rowCount)await audit(db,a.id,'régie.inscrits.'+(grant?'accorder-mandat':'revoquer-mandat'),account,[house,role,reason].filter(Boolean).join(' · '))
}
