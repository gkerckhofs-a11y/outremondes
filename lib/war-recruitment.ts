import {audit,field,one,requireThat,rows,type Db,type Fields} from './db'
import {transportNetwork} from './marches'
import {recruitmentArt} from './formation-art'
import {activeHouseMemberSql} from './house-mandates'

export const candidatesForCommand=(db:Db,house:string)=>rows<{account:string;name:string}>(db,
  `SELECT candidate.account,candidate.name FROM pro_players candidate WHERE candidate.house=$1 AND 'COMMANDEMENT'=ANY(candidate.skills)
   AND EXISTS(${activeHouseMemberSql.replace('$1','candidate.account').replace('$2','candidate.house')}) ORDER BY candidate.name,candidate.id`,[house])

// Les chantiers d'un même système renforcent une seule flottille.
export async function recruitmentSite(db:Db,house:string,cycle:number,fief:string,task:string){
  const orbital=task==='escadre'
  const system=orbital?(await one(db,'SELECT system_name FROM fiefs WHERE id=$1',[fief]))?.system_name:null
  const orbit=orbital?(await transportNetwork(db)).orbitId(system):null
  const group=await one(db,`SELECT g.id,g.display_name,(SELECT count(*)::int FROM war_units WHERE army=g.id AND retired IS NULL) size
    FROM war_groups g WHERE g.house=$1 AND (g.place=$2 OR g.orbit=$3)`,[house,orbital?null:fief,orbit])
  const orders=await rows(db,`SELECT p.id,r.name FROM eco_projects p JOIN fiefs f ON f.id=p.fief
    LEFT JOIN war_recruitment_units u ON u.project=p.id LEFT JOIN war_recruitments r ON r.project=u.identity_project
    WHERE p.house=$1 AND p.cycle=$2 AND p.task=$3 AND p.state IN ('préparé','exécuté')
    AND (p.fief=$4 OR f.system_name=$5) ORDER BY p.created_at,p.id`,[house,cycle,task,fief,system])
  const remaining=3-(group?.size??0)-orders.length
  return {remaining,target:group?.id as string|undefined,size:Number(group?.size??0),pending:orders.length,existing:!!group||orders.length>0,name:group?.display_name||orders.find(o=>o.name)?.name||
    (orbital?'Flottille du système':'Légion du fief')}
}

export async function saveRecruitment(db:Db,f:Fields,house:string,author:string,actor:string,project:string,task:string,decode?:()=>Promise<Buffer>){
  const name=field(f,'nom',80),motto=field(f,'devise',90,false),story=field(f,'histoire',500,false)
  const gallery=f.visuel||'maison',officer=f.officier||null
  requireThat(!officer||(await candidatesForCommand(db,house)).some(p=>p.account===officer),'mandat','Choisissez un membre actif de la Maison ayant Commandement.')
  const art=recruitmentArt[task==='escadre'?'flotte':'legion']
  requireThat(gallery==='maison'||gallery==='import'||Object.hasOwn(art,gallery),'image','Choisissez une illustration de la galerie.')
  const signature=(await one(db,'SELECT name FROM pro_players WHERE id=$1',[author]))?.name
  requireThat(signature,'personnage','Votre personnage doit être actif.')
  let image=null
  if(gallery==='import'){
    requireThat(decode&&f.accord==='oui','image','Choisissez une image et autorisez sa publication.')
    image=(await one(db,'INSERT INTO media(owner,bytes) VALUES($1,$2) RETURNING id',[actor,await decode()]))!.id
  }
  await db.query(`INSERT INTO war_recruitments(project,name,motto,story,officer,gallery,image,author,signature)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[project,name,motto,story,officer,gallery,image,author,signature])
}

// Après toutes les livraisons, seule une formation créée par les projets du cycle peut être baptisée.
export async function commissionRecruits(db:Db,n:number,created:string[]){
  if(!created.length)return
  const orders=await rows(db,`SELECT DISTINCT ON(g.id) r.*,g.id army,p.house FROM war_recruitments r
    JOIN war_recruitment_units item ON item.identity_project=r.project
    JOIN eco_projects p ON p.id=item.project AND p.state='exécuté' AND p.cycle=$1-1
    JOIN war_units u ON u.source=CASE WHEN p.task='escadre' THEN 'escadre/' ELSE 'projet-' END||p.id::text
    JOIN war_groups g ON g.id=u.army AND g.house=p.house
    WHERE g.id=ANY($2::text[]) AND r.formation IS NULL AND g.display_name IS NULL
    ORDER BY g.id,p.created_at,p.id`,[n,created])
  for(const r of orders){
    const description=[r.motto&&'« '+r.motto+' »',r.story].filter(Boolean).join('\n')
    await db.query('UPDATE war_groups SET display_name=$2,description=$3 WHERE id=$1',[r.army,r.name,description])
    await db.query('UPDATE war_recruitments SET formation=$2 WHERE project=$1',[r.project,r.army])
    if(r.image)await db.query(`INSERT INTO war_illustrations(id,formation,house,client,artist,brief,state,image,signature,alt)
      VALUES(gen_random_uuid(),$1,$2,$3,$3,'Portrait de fondation','publiée',$4,$5,$6)`,[r.army,r.house,r.author,r.image,r.signature,r.name])
  }
}

export async function appointRecruits(db:Db,n:number,house:string|null=null){
  const posts=await rows(db,`SELECT g.house,g.id,p.actor,r.officer FROM war_recruitments r JOIN eco_projects p ON p.id=r.project
    JOIN war_groups g ON g.id=r.formation AND g.house=p.house
    JOIN war_warrants w ON w.house=g.house AND w.active AND w.cycle=$1
    JOIN titles t ON t.house=g.house AND t.person=r.author AND t.ended_at IS NULL
    JOIN pro_players l ON l.id=r.author AND l.account=p.actor AND l.house=g.house
    WHERE p.cycle=$1-1 AND r.officer IS NOT NULL AND ($2::text IS NULL OR g.house=$2)
      AND EXISTS(SELECT FROM war_units u WHERE u.army=g.id AND u.retired IS NULL)
      AND NOT EXISTS(SELECT FROM war_commands c WHERE c.army=g.id AND c.cycle=$1)`,[n,house])
  for(const p of posts){
    if(!(await candidatesForCommand(db,p.house)).some(m=>m.account===p.officer))continue
    await db.query('INSERT INTO war_commands(cycle,army,officer) VALUES($1,$2,$3)',[n,p.id,p.officer])
    await audit(db,p.actor,'guerres.commandement',p.id,'Cycle '+n)
  }
}

export async function changedRecruitmentSite(db:Db,project:string,house:string,cycle:number,fief:string,task:string){
  const item=await one(db,'SELECT target FROM war_recruitment_units WHERE project=$1',[project])
  if(!item)return ''
  const site=await recruitmentSite(db,house,cycle,fief,task)
  if(item.target!== (site.target??null)||item.target&&!site.size)
    return 'La formation en station a changé. Projet annulé sans frais.'
  return ''
}
