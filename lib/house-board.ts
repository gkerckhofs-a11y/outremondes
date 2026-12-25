import {admission,membershipFrom,membershipWhere,membershipActive,membershipName} from './house-membership'
import {houseDuty} from './house-duties'
import {allowed,audit,field,notify,one,rows,requireThat,type Actor,type Db,type Fields} from './db'
import {activeHouseMemberSql,houseAdministrator,houseLeader} from './feudal-v54'
import {effectiveMandatesSql,isLocalMandate} from './house-mandates'
import {latestCycle} from './economy-ledger'

async function access(db:Db,a:Actor,home:string){
  requireThat(await one(db,activeHouseMemberSql,[a.id,home]),'maison','Accès réservé aux membres actifs de cette Maison.')
  const me=await one(db,'SELECT id FROM people WHERE account=$1 AND house=$2',[a.id,home])
  const manager=Boolean(await houseLeader(db,a,home)||await houseAdministrator(db,a,home))
  return {person:me!.id,manager}
}

export type HouseMember={
  id:string;account:string;name:string;leader:boolean;confirmed_at:Date;active?:boolean
  duty:string|null;portrait:string|null;public_profile:boolean;profession:string|null;roles:string[];effective:string[]
}

// Le registre et le gouvernement partagent la même population et les mêmes droits.
export async function houseRoster(db:Db,a:Actor,home:string){
  const joined=await admission(db,a.id)
  requireThat(joined?.house===home,'maison','Accès réservé aux membres de cette Maison.')
  const rights={person:joined.person,manager:joined.active&&Boolean(await houseLeader(db,a,home)||await houseAdministrator(db,a,home))}
  const members=await rows<HouseMember>(db,`WITH rights AS MATERIALIZED (
      SELECT account,role FROM ${effectiveMandatesSql} m WHERE scope=$1
    )
    SELECT p.id,p.account,${membershipName} name,CASE WHEN ${membershipActive} THEN p.profession END profession,
    (${membershipActive} AND t.person IS NOT NULL) leader,s.confirmed_at,${membershipActive} active,
    CASE WHEN ${membershipActive} THEN (SELECT duty FROM house_board b WHERE b.house=p.house AND b.assigned=p.id AND duty IS NOT NULL AND outcome IS NULL) END duty,
    (h.listed AND p.published AND ${membershipActive}) public_profile,
    CASE WHEN h.listed AND p.published AND ${membershipActive} THEN p.sheet->>'portrait' END portrait,
    CASE WHEN ${membershipActive} THEN ARRAY(SELECT role FROM mandates WHERE account=p.account AND scope=p.house ORDER BY role) ELSE ARRAY[]::text[] END roles,
    CASE WHEN ${membershipActive} THEN ARRAY(SELECT role FROM rights WHERE account=p.account ORDER BY role) ELSE ARRAY[]::text[] END effective
    ${membershipFrom} LEFT JOIN titles t ON t.person=p.id AND t.house=p.house AND t.ended_at IS NULL ${membershipWhere}
    AND p.house=$1
    ORDER BY leader DESC,name,p.id`,[home])
  return {...rights,members}
}

export async function board(db:Db,a:Actor,home:string){
  const roster=await houseRoster(db,a,home)
  const entries=await rows(db,`SELECT b.*,b.hidden OR (b.kind IN ('proposition','contribution','chronique') AND EXISTS(SELECT 1 FROM social_blocks x WHERE x.owner=$2 AND x.contact=p.account)) masked,coalesce(nullif(btrim(p.sheet->>'nom'),''),'Nouveau membre '||left(p.id::text,6)) writer FROM house_board b JOIN people p ON p.id=b.author
    WHERE b.house=$1 ORDER BY coalesce(b.closed_at,b.created_at) DESC,b.id`,[home,a.id])
  return {...roster,entries,cycle:await latestCycle(db)}
}

export async function boardAction(db:Db,a:Actor,f:Fields){
  const home=field(f,'maison',90)
  const op=field(f,'acte',20)
  if(['proposition','contribution','coordination','clore-proposition','rouvrir-proposition'].includes(op)){
    const joined=await admission(db,a.id)
    requireThat(joined?.house===home,'maison','Accès réservé aux membres de cette Maison.')
    const person=joined.person
    const cycle=await latestCycle(db)
    if(op==='proposition'){
      const domain=field(f,'domaine',30)
      requireThat(domain==='general'||isLocalMandate(domain),'domaine','Choisissez un domaine.')
      const entry=await one(db,"INSERT INTO house_board(house,author,kind,content,domain,cycle) VALUES($1,$2,'proposition',$3,$4,$5) RETURNING id",
        [home,person,field(f,'texte',1200),domain,cycle?.trading?cycle.number:null])
      await audit(db,a.id,'maison.proposition',entry!.id,domain)
      return
    }
    const entry=await one(db,"SELECT * FROM house_board WHERE house=$1 AND id::text=$2 AND kind IN ('proposition','mission','objectif') AND (CASE WHEN $3='rouvrir-proposition' THEN outcome IS NOT NULL ELSE outcome IS NULL END) FOR UPDATE",[home,field(f,'id',36),op])
    requireThat(entry,'affaire','Cette affaire est indisponible ou clôturée.')
    if(op==='contribution'){
      requireThat(!entry.duty,'affaire','Les fonctions de service ne sont pas des affaires collectives.')
      const comment=await one(db,"INSERT INTO house_board(house,author,kind,content,parent) VALUES($1,$2,'contribution',$3,$4) RETURNING id",[home,person,field(f,'texte',1200),entry.id])
      await audit(db,a.id,'maison.contribution',comment!.id,entry.id)
      return
    }
    requireThat(entry.kind==='proposition'&&joined.active,'mandat_absent','La coordination exige un personnage actif.')
    const manager=Boolean(await houseLeader(db,a,home)||await houseAdministrator(db,a,home))
    const coordinator=entry.domain!=='general'&&isLocalMandate(entry.domain)&&await allowed(db,a,entry.domain,home)
    requireThat(manager||(op!=='rouvrir-proposition'&&coordinator),'mandat_absent','Seul le titulaire, son administrateur ou le mandataire du domaine peut coordonner.')
    if(op==='coordination'){
      const target=await one(db,"SELECT id,account FROM people WHERE id::text=$1 AND house=$2",[field(f,'membre',36),home])
      requireThat(target&&await one(db,activeHouseMemberSql,[target.account,home]),'membre','Choisissez un membre actif de votre Maison.')
      // A stale or parallel assignment cannot silently overwrite a different coordinator.
      requireThat((entry.assigned??'')===(f.precedente??''),'affaire','Le responsable a changé. Rechargez le registre.')
      if(entry.assigned===target.id)return
      await db.query('UPDATE house_board SET assigned=$1 WHERE id=$2',[target.id,entry.id])
      await audit(db,a.id,'maison.coordination',entry.id,(entry.assigned??'—')+' → '+target.id)
      if(target.account!==a.id)await notify(db,target.account,'Votre Maison vous confie la coordination d’une proposition. Consultez le Registre de la Maison.')
    }else if(op==='rouvrir-proposition'){
      const reason=field(f,'texte',1186)
      await db.query("UPDATE house_board SET outcome=NULL,closed_at=NULL,closed_by=NULL,assigned=NULL WHERE id=$1",[entry.id])
      await db.query("INSERT INTO house_board(house,author,kind,content,parent) VALUES($1,$2,'contribution',$3,$4)",[home,person,'Réouverture : '+reason,entry.id])
      await audit(db,a.id,'maison.rouvrir-proposition',entry.id,reason)
    }else{
      const reason=field(f,'texte',1189)
      await db.query("UPDATE house_board SET outcome='accompli',closed_at=now(),closed_by=$1 WHERE id=$2",[person,entry.id])
      await db.query("INSERT INTO house_board(house,author,kind,content,parent) VALUES($1,$2,'contribution',$3,$4)",[home,person,'Clôture : '+reason,entry.id])
      await audit(db,a.id,'maison.clore-proposition',entry.id,reason)
    }
    return
  }
  const {person,manager}=await access(db,a,home)
  if(op==='accompli'||op==='annulé'){
    const updated=await one(db,`UPDATE house_board SET outcome=$1,closed_at=now(),closed_by=$2
      WHERE house=$3 AND id::text=$4 AND outcome IS NULL AND kind IN ('mission','objectif')
      AND ($5 OR (assigned=$2 AND $1='accompli')) RETURNING id,duty,assigned`,[op,person,home,field(f,'id',36),manager])
    requireThat(updated,'mission','Action indisponible ou déjà clôturée.')
    if(updated.duty){
      const target=await one(db,'SELECT account FROM people WHERE house=$1 AND id=$2',[home,updated.assigned])
      if(target?.account&&target.account!==a.id)await notify(db,target.account,'Fin de votre fonction de service · '+houseDuty(updated.duty)?.[1]+'.')
      await audit(db,a.id,'v54.fonction',home,updated.assigned+' · '+updated.duty+' · '+op)
    }
    await audit(db,a.id,'maison.'+op,updated.id)
    return
  }
  if(op==='fonction'){
    requireThat(manager,'mandat_absent','La direction de la Maison est requise.')
    const target=await one(db,'SELECT id,account FROM people WHERE id::text=$1 AND house=$2 FOR UPDATE',[field(f,'membre',36),home])
    requireThat(target&&await one(db,activeHouseMemberSql,[target.account,home]),'membre','Choisissez un membre actif de votre Maison.')
    const duty=houseDuty(field(f,'fonction',48))
    requireThat(duty,'fonction','Choisissez une fonction de service.')
    const current=await one(db,'SELECT id,duty FROM house_board WHERE house=$1 AND assigned=$2 AND duty IS NOT NULL AND outcome IS NULL',[home,target.id])
    if(current?.duty===duty[0])return
    requireThat((current?.id??'')===(f.precedente??''),'fonction','La fonction a changé. Rechargez les nominations.')
    if(current){
      const ended=await db.query("UPDATE house_board SET outcome='annulé',closed_at=now(),closed_by=$1 WHERE id=$2 AND outcome IS NULL",[person,current.id])
      requireThat(ended.rowCount,'fonction','La fonction a changé. Rechargez les nominations.')
      await audit(db,a.id,'v54.fonction',home,target.id+' · '+current.duty+' · annulé')
    }
    const content=duty[1]+' · '+duty[2]
    await db.query("INSERT INTO house_board(house,author,kind,content,assigned,duty) VALUES($1,$2,'mission',$3,$4,$5)",[home,person,content,target.id,duty[0]])
    await notify(db,target.account,'Votre Maison vous confie une fonction de service · '+content+' Consultez le Registre de la Maison.')
    await audit(db,a.id,'v54.fonction',home,target.id+' · '+duty[1])
    return
  }
  requireThat(manager&&['objectif','mission','chronique'].includes(op),'mandat_absent','La direction de la Maison est requise.')
  const cycle=await latestCycle(db)
  if(op==='objectif')requireThat(cycle?.trading&&String(cycle.number)===f.cycle,'cycle','Rechargez le registre pour le cycle ouvert.')
  const target=op==='mission'?await one(db,'SELECT id,account FROM people WHERE id::text=$1 AND house=$2',[field(f,'membre',36),home]):null
  if(op==='mission')requireThat(target&&await one(db,activeHouseMemberSql,[target.account,home]),'membre','Choisissez un membre actif de votre Maison.')
  const entry=await one(db,`INSERT INTO house_board(house,author,kind,content,assigned,cycle)
    VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[home,person,op,field(f,'texte',1200),target?.id,cycle?.trading?cycle.number:null])
  if(target)await notify(db,target.account,'Une mission vous attend dans Ma Maison → Registre de la Maison.')
  await audit(db,a.id,'maison.'+op,entry!.id)
}
