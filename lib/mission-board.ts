import { randomUUID } from 'node:crypto'
import { field, notify, one, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { available, openForOrders, personalAccount } from './economy-ledger'
import { activeRoster, adminSql, bodies } from './institution-life'
import { amount, civil, civilProfile, mayContact, payerFor, stillPayer, uuid, type Professional } from './professional'
import { proposeCommission } from './professional-contracts'

export const boardPath='/jeu/professions?vue=annuaire&onglet=missions'

export async function representedInstitutions(db:Db,person:string){
  return (await rows(db,`SELECT a.institution FROM institution_admins a JOIN (${activeRoster}) r
    ON r.person=a.person WHERE a.person=$1 ORDER BY a.institution`,[person]))
    .map(r=>String(r.institution)).filter(id=>Object.hasOwn(bodies,id))
}

async function checkSponsor(db:Db,p:Professional,institution:string|null,payer:string,price:number,publicCheck=false){
  if(institution)requireThat(Object.hasOwn(bodies,institution)&&payer===personalAccount(p.id)
    &&(await one(db,adminSql+' FOR UPDATE OF a',[institution]))?.person===p.id,
    'institution',publicCheck?'Cette offre n’est plus disponible.':'La représentation de cette institution est requise.')
  requireThat(await stillPayer(db,p.id,payer),'mandat',publicCheck?'Cette offre n’est plus disponible.':'Vous ne pouvez plus engager ce compte.')
  if(!publicCheck)requireThat(await available(db,payer,'C')>=price,'fonds','Les crédits disponibles sont insuffisants.')
}

export async function missionAction(db:Db,a:Actor,p:Professional,f:Fields){
  const cycle=await openForOrders(db,Number(f.cycle)),id=uuid(f.id)
  if(f.operation==='bourse-publier'){
    const title=field(f,'titre',90),terms=field(f,'travail',800),skill=civil(f.competence)
    const corps=f.corps||null
    requireThat(!corps||corps==='legion'&&skill==='COMBAT_CONVENTIONNEL'||corps==='garde'&&skill==='PROTECTION',
      'corps','Choisissez Combat conventionnel pour la légion ou Protection pour la Garde.')
    const prefix='institution/'
    const price=amount(f.prix),institution=f.emetteur?.startsWith(prefix)?f.emetteur.slice(prefix.length):null
    requireThat(price>0,'prix','Une mission rémunérée exige au moins un crédit.')
    const payer=await payerFor(db,p,a,institution?'personnel':f.emetteur)
    await checkSponsor(db,p,institution,payer,price)
    const created=await one(db,`INSERT INTO pro_missions(id,cycle,client,skill,title,terms,price,payer,institution,corps)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING id`,
      [id,cycle,p.id,skill,title,terms,price,payer,institution,corps])
    requireThat(created,'mission','Cette mission existe déjà. Choisissez un autre titre pour une nouvelle mission.')
    return
  }
  // Toutes les décisions sur une offre passent par le même verrou.
  const m=await one(db,'SELECT * FROM pro_missions WHERE id=$1 AND cycle=$2 AND NOT withdrawn FOR UPDATE',[id,cycle])
  requireThat(m&&!await one(db,'SELECT 1 FROM pro_contracts WHERE mission=$1',[id]),'mission','Cette mission est indisponible.')
  if(f.operation==='bourse-retirer'){
    requireThat(m.client===p.id,'mission','Seul le commanditaire peut retirer cette mission.')
    await db.query('UPDATE pro_missions SET withdrawn=true WHERE id=$1',[id])
    return
  }
  if(f.operation==='bourse-renoncer'){
    requireThat(await one(db,'DELETE FROM pro_mission_bids WHERE mission=$1 AND candidate=$2 RETURNING mission',[id,p.id]),
      'mission','Candidature indisponible.')
    return
  }
  if(f.operation==='bourse-postuler'){
    const client=await civilProfile(db,m.client)
    requireThat(client&&client.account!==a.id&&p.skills.includes(m.skill)&&await mayContact(db,p.id,m.client),
      'mission','Cette mission est indisponible ou vous ne possédez pas la compétence.')
    requireThat(await eligibleCorps(db,p.id,m.corps),'corps','Ce contrat exige une qualification militaire.')
    await checkSponsor(db,client,m.institution,m.payer,m.price,true)
    const bid=await one(db,`INSERT INTO pro_mission_bids(mission,candidate,note) VALUES($1,$2,$3)
      ON CONFLICT DO NOTHING RETURNING mission`,[id,p.id,field(f,'motivation',450)])
    requireThat(bid,'mission','Votre candidature est déjà enregistrée.')
    await notify(db,client.account,'Une candidature vous attend dans la Bourse impériale des missions.')
    return
  }
  requireThat(f.operation==='bourse-choisir'&&m.client===p.id,'mission','Seul le commanditaire peut retenir une candidature.')
  const candidate=await civilProfile(db,uuid(f.candidat))
  requireThat(candidate&&candidate.account!==a.id&&candidate.skills.includes(m.skill)
    &&await mayContact(db,p.id,candidate.id)&&await one(db,'SELECT 1 FROM pro_mission_bids WHERE mission=$1 AND candidate=$2',[id,candidate.id]),
    'candidature','Cette candidature n’est plus disponible.')
  requireThat(await eligibleCorps(db,candidate.id,m.corps),'corps','Cette qualification militaire n’est plus valide.')
  await checkSponsor(db,p,m.institution,m.payer,m.price)
  await proposeCommission(db,p,{id:randomUUID(),cycle,mission:id,provider:candidate.id,skill:m.skill,
    payer:m.payer,price:m.price,terms:m.title+' — '+m.terms,rights:'Remise privée au commanditaire',significant:false})
}

export async function eligibleCorps(db:Db,id:string,corps:string|null){
  return !corps||Boolean(await one(db,"SELECT 1 FROM military_roster WHERE id=$1 AND ($2='legion' OR guard)",[id,corps]))
}

export async function missionBoard(db:Db,p:Professional,cycle:number){
  const offers=await rows(db,`SELECT m.id,m.corps,m.title,m.terms,m.price,m.skill,m.institution,m.client=$1 AS mine,
    p.name AS author,h.name AS house_name,b.note AS my_note,m.withdrawn,
    CASE WHEN $1=c.provider OR $1=m.client THEN c.id END AS contract,
    c.id IS NOT NULL AS assigned
    FROM pro_missions m JOIN civil_players p ON p.id=m.client
    LEFT JOIN houses h ON 'maison:'||h.id=m.payer
    LEFT JOIN pro_contracts c ON c.mission=m.id
    LEFT JOIN pro_mission_bids b ON b.mission=m.id AND b.candidate=$1
    WHERE m.cycle=$2 AND (m.client=$1 OR b.candidate IS NOT NULL OR (NOT m.withdrawn AND c.id IS NULL))
    AND NOT EXISTS(SELECT FROM social_blocks s WHERE (s.owner=$3 AND s.contact=p.account) OR (s.contact=$3 AND s.owner=p.account))
    ORDER BY m.posted_at DESC,m.id`,[p.id,cycle,p.account])
  const applications=await rows(db,`SELECT b.mission,b.candidate,b.note,p.name FROM pro_mission_bids b
    JOIN pro_missions m ON m.id=b.mission JOIN civil_players p ON p.id=b.candidate
    WHERE m.client=$1 AND m.cycle=$2 AND NOT m.withdrawn AND m.skill=ANY(p.skills)
    AND (m.corps IS NULL OR EXISTS(SELECT FROM military_roster r WHERE r.id=p.id AND (m.corps='legion' OR r.guard)))
    AND NOT EXISTS(SELECT FROM pro_contracts c WHERE c.mission=m.id)
    AND NOT EXISTS(SELECT FROM social_blocks s WHERE (s.owner=$3 AND s.contact=p.account) OR (s.contact=$3 AND s.owner=p.account))
    ORDER BY p.name,b.candidate`,[p.id,cycle,p.account])
  return {offers,applications}
}
