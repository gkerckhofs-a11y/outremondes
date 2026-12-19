import {audit,field,notify,one,rows,requireThat,type Actor,type Db,type Fields} from './db'
import {activeHouseMemberSql,houseAdministrator,houseLeader} from './feudal-v54'
import {latestCycle} from './economy-ledger'

async function access(db:Db,a:Actor,home:string){
  requireThat(await one(db,activeHouseMemberSql,[a.id,home]),'maison','Accès réservé aux membres actifs de cette Maison.')
  const me=await one(db,'SELECT id FROM people WHERE account=$1 AND house=$2',[a.id,home])
  const manager=Boolean(await houseLeader(db,a,home)||await houseAdministrator(db,a,home))
  return {person:me!.id,manager}
}

export async function board(db:Db,a:Actor,home:string){
  const rights=await access(db,a,home)
  const members=await rows(db,`SELECT p.id,p.sheet->>'nom' name,t.person IS NOT NULL leader,s.confirmed_at,
    ARRAY(SELECT role FROM mandates WHERE account=p.account AND scope=p.house) roles
    FROM pro_players p JOIN seats s ON s.account=p.account
    LEFT JOIN titles t ON t.person=p.id AND t.house=p.house AND t.ended_at IS NULL
    WHERE p.house=$1 AND EXISTS(SELECT 1 FROM accounts a WHERE a.id=p.account AND a.kind<>'npc')
    AND NOT EXISTS(SELECT 1 FROM aura_death_recognitions d WHERE d.person=p.id)
    ORDER BY leader DESC,name,p.id`,[home])
  const entries=await rows(db,`SELECT b.*,p.sheet->>'nom' writer FROM house_board b JOIN people p ON p.id=b.author
    WHERE b.house=$1 ORDER BY coalesce(b.closed_at,b.created_at) DESC,b.id`,[home])
  return {...rights,members,entries,cycle:await latestCycle(db)}
}

export async function boardAction(db:Db,a:Actor,f:Fields){
  const home=field(f,'maison',90)
  const {person,manager}=await access(db,a,home)
  const op=field(f,'acte',20)
  if(op==='accompli'||op==='annulé'){
    const updated=await one(db,`UPDATE house_board SET outcome=$1,closed_at=now(),closed_by=$2
      WHERE house=$3 AND id::text=$4 AND outcome IS NULL AND kind<>'chronique'
      AND ($5 OR (assigned=$2 AND $1='accompli')) RETURNING id`,[op,person,home,field(f,'id',36),manager])
    requireThat(updated,'mission','Action indisponible ou déjà clôturée.')
    await audit(db,a.id,'maison.'+op,updated.id)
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
