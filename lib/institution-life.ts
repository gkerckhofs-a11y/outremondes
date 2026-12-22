import {audit,field,notify,one,rows,requireThat,type Actor,type Db,type Fields} from './db'
import {memberSql,politicalAction} from './politics'
import {imperialOffices,imperialRecipe} from './imperial-appointments'
import {souffleEnabled} from './souffle-offices'
import {individualModule} from './individual-modules'
import {chapters,guilds,uuid} from './professional'
import {launchEnabled} from './feudal-v54'

export const bodies:Record<string,string>={
  couronne:'Couronne',gouvernement:'Gouvernement impérial',lords:'Chambre des Lords',
  'chambre-guildes':'Chambre des Guildes','college-electoral':'Collège électoral',
  garde:'Garde impériale',honneurs:'Grande Chancellerie des Honneurs',
  'cour-des-sceaux':'Cour des Sceaux',medecine:'Collège impérial de médecine',
  'trois-voix':'Conseil des Trois Voix',naera:'Naëra',eren:'Éren',ilyr:'Ilyr',
  ...guilds,...chapters
}
export const isGuild=(id:string)=>Object.hasOwn(guilds,id)
export const registerPath=(id:string)=>'/institutions/registre-'+id
export const institutionPath=(id:string)=>'/institutions/'+id
export const activeRoster=memberSql+' AND NOT EXISTS(SELECT FROM aura_death_recognitions d WHERE d.person=p.id)'
export const adminSql=`SELECT m.person,m.account,a.revision FROM institution_admins a
  JOIN (${activeRoster}) m ON m.person=a.person WHERE a.institution=$1`

// Ces appartenances sont lues dans les registres qui font foi, sans recopier de mandat.
async function sources(db:Db,id:string){
  const cycle="(SELECT max(number) FROM eco_cycles WHERE starts<=now() AND now()<ends AND state='ouvert')"
  if(isGuild(id))return `
    SELECT person,'Membre' role FROM pro_affiliations WHERE guild=$1 AND state='active'
    UNION ALL SELECT p.id,'Représentation à la Chambre' FROM political_seats s JOIN people p ON p.account=s.holder WHERE chamber='guildes' AND seat=$1
    UNION ALL SELECT person,CASE WHEN role='admettre' THEN 'Admissions' ELSE 'Trésorerie' END FROM pro_mandates WHERE scope=$1 AND role IN ('admettre','trésor-guilde') AND active AND until_at>now()`
  if(Object.hasOwn(chapters,id))return `
    SELECT k.person,'Chevalier' role FROM pro_knights k JOIN nobility_recognitions n ON n.person=k.person AND n.source=k.act
      WHERE k.chapter=$1 AND n.kind='MERIT' AND n.status='ACTIVE' AND n.visibility='PUBLIC'
    UNION ALL SELECT person,'Noviciat' FROM pro_novices WHERE chapter=$1 AND visibility='PUBLIC' AND state IN ('noviciat','examen')
    UNION ALL SELECT m.person,CASE m.role WHEN 'maître-chevalier' THEN 'Maître chevalier' ELSE 'Garde du chapitre' END
      FROM pro_mandates m JOIN pro_knights k ON k.person=m.person AND k.chapter=m.scope
      JOIN nobility_recognitions n ON n.person=k.person AND n.source=k.act AND n.kind='MERIT' AND n.status='ACTIVE' AND n.visibility='PUBLIC'
      WHERE m.scope=$1 AND m.role IN ('maître-chevalier','garde-chapitre') AND m.active AND m.until_at>now()`
  if(id==='medecine')return `
    SELECT o.person,CASE WHEN c.person IS NULL THEN 'Médecin assermenté' ELSE 'Premier Médecin' END role
    FROM college_oaths o JOIN pro_players pp ON pp.id=o.person AND pp.profession='MEDECIN'
    LEFT JOIN college_chairs c ON c.person=o.person AND c.cycle=${(await individualModule(db,'santé'))?.cycle??'NULL'}`
  if(id==='lords'||id==='chambre-guildes')return `SELECT p.id person,coalesce(h.name,s.seat) role FROM political_seats s JOIN people p ON p.account=s.holder
    LEFT JOIN houses h ON h.id=s.seat AND s.chamber='lords' WHERE s.chamber=CASE WHEN $1='lords' THEN 'lords' ELSE 'guildes' END`
  if(id==='couronne')return "SELECT p.id person,'Souverain' role FROM mandates m JOIN people p ON p.account=m.account WHERE m.role='souverain' AND scope=''"
  if(id==='college-electoral'&&await launchEnabled(db))return "SELECT t.person,'Comte électeur' role FROM titles t JOIN house_ranks_v54 r ON r.id=t.house WHERE r.rank='COMTE_ELECTEUR' AND t.ended_at IS NULL"
  if(['gouvernement','garde','cour-des-sceaux'].includes(id)&&await imperialRecipe(db)){
    if(id==='cour-des-sceaux')return "SELECT person,label role FROM imperial_dignities_v541 WHERE kind IN ('juge','grand-juge','juge-suppleant') AND ended_at IS NULL"
    if(id==='garde')return `SELECT o.person,'Garde impériale' role FROM military_oaths o
      JOIN military_roster r ON r.id=o.person AND r.house=o.house
      WHERE o.imperial AND o.accepted_at IS NOT NULL AND o.ended_at IS NULL
      UNION ALL SELECT nominee person,'Maréchal impérial' role FROM imperial_appointments WHERE office='marechal' AND state='en fonction'
      UNION ALL SELECT a.commander,'Commandement d’escorte' FROM imperial_guard_authorizations a JOIN imperial_guard_postings p USING(army,cycle) WHERE p.withdrawn_at IS NULL AND a.cycle=${cycle}`
    return "SELECT nominee person,office role FROM imperial_appointments WHERE state='en fonction'"
  }
  if(['naera','eren','ilyr','trois-voix'].includes(id)&&await souffleEnabled(db)){
    if(id==='trois-voix')return `SELECT v.person,'Représentation · '||v.tradition role FROM souffle_voters_v51 v JOIN souffle_polls_v51 p ON p.id=v.poll
      WHERE p.kind='trois-voix' AND p.opened_at IS NOT NULL AND p.closed_at IS NULL AND p.closes_at>now()`
    return "SELECT holder person,role FROM souffle_offices_v51 WHERE tradition=$1 AND state='active' AND (term_until_cycle IS NULL OR term_until_cycle>(SELECT max(number) FROM eco_cycles WHERE starts<=now()))"
  }
  return 'SELECT NULL::uuid person,NULL::text role WHERE false'
}

export async function affiliations(db:Db,id:string,internal=false){
  const origin=await sources(db,id)
  const data=await rows<{person:string;name:string;roles:string[];manual:boolean}>(db,`
    WITH actual AS (${origin}), combined AS (
      SELECT person,role,false manual FROM actual
      UNION ALL SELECT person,'Membre inscrit',true FROM institution_members WHERE institution=$1
    )
    SELECT m.person,m.name,array_agg(DISTINCT r.role ORDER BY r.role) roles,bool_or(r.manual) manual
    FROM combined r JOIN (${activeRoster}) m ON m.person=r.person JOIN people p ON p.id=m.person JOIN houses h ON h.id=m.house
    WHERE ($2 OR p.published AND h.listed) GROUP BY m.person,m.name ORDER BY m.name,m.person`,[id,internal])
  return data.map(r=>({...r,roles:r.roles.map(role=>{
    if(id==='gouvernement'&&Object.hasOwn(imperialOffices,role))return imperialOffices[role as keyof typeof imperialOffices].title
    if(id==='chambre-guildes'&&isGuild(role))return guilds[role]
    return role
  })}))
}

export async function addressLetter(db:Db,a:Actor,f:Fields){
  const id=f.institution
  requireThat(Object.hasOwn(bodies,id)&&f.operation==='message'&&f.canal==='lettre','institution','Institution inconnue.')
  const recipient=await one(db,adminSql+' FOR UPDATE OF a',[id])
  requireThat(recipient&&recipient.revision===Number(f.version),'institution','Le registre a changé. Vérifiez le destinataire avant de renvoyer la missive.')
  // Le canal privé conserve ses blocages, signalements et garanties contre les doubles envois.
  return politicalAction(db,a,{operation:'message',canal:'lettre',document:f.document,destinataire:recipient.account,
    titre:'['+bodies[id]+'] '+field(f,'titre',90),texte:field(f,'texte',5000)})
}

export async function requestMembership(db:Db,a:Actor,id:string,f:Fields){
  const me=await one(db,activeRoster+' AND p.account=$1',[a.id])
  requireThat(me&&!isGuild(id),'institution','Une fiche active est requise. Utilisez Mes guildes pour une affiliation professionnelle.')
  if(f.choix==='retirer-demande'){
    const result=await db.query("UPDATE institution_requests SET outcome='retirée',ended_at=now() WHERE id=$1 AND institution=$2 AND person=$3 AND outcome IS NULL",[uuid(f.demande),id,me.person])
    requireThat(result.rowCount===1,'institution','Cette demande est déjà close.')
  }else{
    await db.query('INSERT INTO institution_admins(institution) VALUES($1) ON CONFLICT DO NOTHING',[id])
    const admin=await one(db,adminSql+' FOR UPDATE OF a',[id])
    requireThat(admin?.person!==me.person,'institution','Vous ne pouvez instruire votre propre demande.')
    requireThat(!(await affiliations(db,id,true)).some(x=>x.person===me.person),'institution','Vous êtes déjà inscrit.')
    const result=await db.query('INSERT INTO institution_requests(institution,person,reason) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[id,me.person,field(f,'motif',1200)])
    requireThat(result.rowCount===1,'institution','Une candidature est déjà déposée.')
    if(admin)await notify(db,admin.account,bodies[id]+' · Une candidature vous attend dans le registre des membres.')
  }
  await audit(db,a.id,'institution.'+f.choix,id,me.person)
  return institutionPath(id)+'#rejoindre'
}
export async function recordAction(db:Db,a:Actor,id:string,f:Fields){
  if(f.choix==='retirer-archive'){
    const result=await db.query("UPDATE institution_records SET withdrawn_at=now() WHERE institution=$1 AND id=$2 AND kind IN ('Décision','Publication') AND withdrawn_at IS NULL",[id,uuid(f.archive)])
    requireThat(result.rowCount===1,'institution','Cette publication ne peut être retirée.')
  }else{
    requireThat(['Décision','Publication'].includes(f.type),'institution','Type de publication inconnu.')
    const result=await db.query('INSERT INTO institution_records(id,institution,kind,title,body) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',
      [uuid(f.archive),id,f.type,field(f,'titre',140),field(f,'texte',5000)])
    requireThat(result.rowCount===1,'institution','Cette publication a déjà été enregistrée.')
  }
  await audit(db,a.id,'institution.'+f.choix,id,f.archive)
  return registerPath(id)+'#archives'
}

export async function archives(db:Db,id:string){
  const records=await rows(db,`SELECT r.id,r.kind,r.title,r.body,r.created_at,CASE WHEN p.published AND h.listed AND p.state='actif' THEN p.sheet->>'nom' END AS name
    FROM institution_records r LEFT JOIN people p ON p.id=r.subject LEFT JOIN houses h ON h.id=p.house WHERE r.institution=$1 AND r.withdrawn_at IS NULL ORDER BY r.created_at DESC`,[id])
  if(['lords','chambre-guildes','couronne'].includes(id))
    records.push(...await rows(db,"SELECT id,'Loi promulguée' kind,title,body,decision_at created_at FROM political_texts WHERE kind='loi' AND state='publié'"))
  if(['naera','eren','ilyr','trois-voix'].includes(id)&&await souffleEnabled(db))
    records.push(...await rows(db,`SELECT a.poll id,'Acte promulgué' kind,a.title,a.text_version body,a.promulgated_at created_at FROM souffle_acts_v51 a JOIN souffle_polls_v51 p ON p.id=a.poll WHERE coalesce(p.tradition,'trois-voix')=$1`,[id]))
  if(id==='gouvernement'&&await imperialRecipe(db)){
    const appointments=await rows(db,`SELECT a.document id,'Nomination' kind,a.office,a.started_at created_at,CASE WHEN p.published AND h.listed AND p.state='actif' THEN p.sheet->>'nom' END AS name
      FROM imperial_appointments a JOIN people p ON p.id=a.nominee JOIN houses h ON h.id=p.house WHERE a.started_at IS NOT NULL`)
    records.push(...appointments.map(x=>({...x,title:imperialOffices[x.office as keyof typeof imperialOffices].title})))
  }
  return records.sort((a,b)=>Number(b.created_at)-Number(a.created_at))
}
