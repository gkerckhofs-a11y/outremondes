import { createHash } from 'node:crypto'
import { audit, one, permit, requireThat, rows, type Actor, type Db, type Fields } from './db'
import { unionYear } from './dynasty-tree'

export const dynasticCorrections = [
  { ref:'KR6', candidate:'cb0d15cc-560c-5261-8d95-b079f0082903', previous:'Althéa Kryos', name:'Althéa Sereïm',
    parents:['SE1','KR3'], year:580, children:['Névan Sereïm','Isalys Sereïm'], maternal:'sereim', transmission:'Sereïm',
    reason:'Continuité du lignage ducal de Lyréa Sereïm, conformément à la convention des époux.' },
  { ref:'OR6', candidate:'17a6e8a5-6b50-55dc-973f-c18c3b7fa40d', previous:'Lysia Ordan', name:'Lysia Aelys',
    parents:['AE2','OR2'], year:573, children:['Maëlys Aelys'], maternal:'aelys', transmission:'Aelys',
    reason:'Continuité du lignage ducal d’Ysoria Aelys, conformément à la convention des époux.' },
  { ref:'OR5', candidate:'54fe32f4-ab86-5800-9890-9f07a3094452', previous:'Nérys Ordan', name:'Nérys Valdrenn',
    parents:['VL3','OR3'], year:584, children:['Ronan Valdrenn'], maternal:null, transmission:null, reason:null },
] as const

export const duchesses612=[
  {ref:'SE1',house:'sereim',name:'Lyréa Sereïm',label:'Duchesse de Sereïm · Sœur du Grand Argentier'},
  {ref:'AE2',house:'aelys',name:'Ysoria Aelys',label:'Duchesse d’Aelys · Sœur de l’Empereur'},
] as const

export async function inspectDuchess612(db:Db,ref:string) {
  const subject=duchesses612.find(entry=>entry.ref===ref)
  requireThat(subject,'duchesse','Dossier ducal indisponible.')
  const record=await one(db,`SELECT p.id person,p.sheet->>'nom' name,d.id attestation,d.details->>'person' attested_person,
      t.person holder
    FROM dynasty_roles r JOIN dynasty_batches b ON b.version=r.version AND b.approved_at IS NOT NULL
    JOIN people p ON p.id=r.person AND p.house=r.house AND p.state IN ('actif','distribution')
    JOIN houses h ON h.id=r.house AND h.state='historique'
    LEFT JOIN acts d ON d.house=r.house AND d.kind='attestation-duchesse-612'
    LEFT JOIN titles t ON t.house=r.house AND t.ended_at IS NULL
    WHERE r.ref=$1 AND r.house=$2`,[ref,subject.house])
  const attested=Boolean(record?.attestation && record.attested_person===record.person)
  const conflict=Boolean(record?.holder && record.holder!==record.person ||
    record?.attestation && record.attested_person!==record.person)
  return {subject,record,attested,conflict,ready:record?.name===subject.name && !conflict}
}

export async function attestDuchess612(db:Db,a:Actor,f:Fields) {
  await permit(db,a,'régie')
  const review=await inspectDuchess612(db,f.ref)
  requireThat(review.ready && review.record?.person===f.personne && f.confirmer==='oui',
    'duchesse','La fiche rapprochée a changé ou un titre en vigueur concerne une autre personne.')
  if(review.attested)return
  await db.query("INSERT INTO acts(house,kind,actor,details) VALUES($1,'attestation-duchesse-612',$2,$3)",
    [review.subject.house,a.id,{ref:review.subject.ref,person:review.record.person,label:review.subject.label,edition:612}])
  await audit(db,a.id,'dynasties.attestation-duchesse-612',review.record.person,review.subject.ref)
}

type Role = { candidate:string; ref:string; person:string; account:string|null; performer:string|null; name:string; revision:number }
type Marriage = { id:string; source:string; branch:string|null; union_year:number|null; version:number|null;
  transmitted_name:string|null; transmission_reason:string|null; secret:boolean|null }
type Review = {
  change:typeof dynasticCorrections[number]; block:string|null; applied:boolean;
  target?:Role; marriage?:Marriage; fingerprint?:string; required:string[]; signed:string[];
}

export async function inspectDynasticCorrection(db:Db,ref:string):Promise<Review> {
  const change=dynasticCorrections.find(c=>c.ref===ref)
  requireThat(change,'rectification','Rectification indisponible.')
  const missing=(block:string):Review=>({change,block,applied:false,required:[],signed:[]})
  const done=await one(db,'SELECT 1 FROM dynasty_name_corrections_612 WHERE correction=$1',[ref])
  if(done)return {change,block:null,applied:true,required:[],signed:[]}
  const roster=await rows<Role>(db,`SELECT r.candidate,r.ref,r.person,p.account,p.sheet->>'nom' name,p.revision,
    performer.applicant performer FROM dynasty_roles r JOIN dynasty_batches b ON b.version=r.version AND b.approved_at IS NOT NULL
    JOIN people p ON p.id=r.person LEFT JOIN casting_requests performer ON performer.candidate=r.candidate AND performer.state='attribué'
    WHERE r.ref=ANY($1::text[]) AND p.state IN ('actif','historique','distribution')`,[[ref,...change.parents]])
  const target=roster.find(r=>r.ref===ref && r.candidate===change.candidate)
  const parents=change.parents.map(p=>roster.find(r=>r.ref===p)?.person)
  if(!target || parents.some(p=>!p))return missing('Les fiches de référence doivent être rapprochées et approuvées.')
  if(![change.previous,change.name].some(name=>name===target.name))
    return missing('Le nom actuel diffère du dossier approuvé. La Régie doit examiner cette divergence.')
  const marriages=await rows<Marriage>(db,`SELECT f.id,f.source,c.branch,c.union_year,c.version,c.transmitted_name,c.transmission_reason,c.secret
    FROM family f LEFT JOIN family_cases c ON c.link=f.id
    WHERE f.kind='union' AND f.state='reconnu' AND LEAST(f.a,f.b)=LEAST($1::uuid,$2::uuid) AND GREATEST(f.a,f.b)=GREATEST($1::uuid,$2::uuid)`,parents)
  const marriage=marriages[0]
  if(marriages.length!==1 || marriage.secret || unionYear({kind:'union',a:parents[0]!,b:parents[1]!,
    source:marriage.source,branch:marriage.branch||'',unionYear:marriage.union_year})!==change.year)
    return missing('L’union publique reconnue et son année doivent correspondre au dossier.')
  const siblings=await rows<Role>(db,`SELECT r.candidate,r.ref,r.person,p.account,p.sheet->>'nom' name,p.revision,performer.applicant performer
    FROM family f JOIN family other ON other.b=f.b AND other.a=$2
    JOIN dynasty_roles r ON r.person=f.b JOIN dynasty_batches b ON b.version=r.version AND b.approved_at IS NOT NULL
    JOIN people p ON p.id=r.person LEFT JOIN casting_requests performer ON performer.candidate=r.candidate AND performer.state='attribué'
    LEFT JOIN family_cases fa ON fa.link=f.id LEFT JOIN family_cases fb ON fb.link=other.id
    WHERE f.a=$1 AND f.kind='filiation' AND other.kind='filiation' AND f.state='reconnu' AND other.state='reconnu'
      AND NOT coalesce(fa.secret,false) AND NOT coalesce(fb.secret,false) ORDER BY r.ref`,parents)
  if(!siblings.some(person=>person.person===target.person) || siblings.length!==change.children.length+1 ||
    !change.children.every(name=>siblings.some(s=>s.person!==target.person && s.name===name)))
    return missing('La fratrie attestée doit correspondre à la composition du dossier.')
  if(change.maternal) {
    const title=await inspectDuchess612(db,change.parents[0])
    if(title.conflict || !title.record || !(title.attested || title.record.holder===parents[0]))
      return missing('Le titre ducal de la mère doit être attesté et compatible avec le registre.')
  }
  if(change.transmission && marriage.transmitted_name && (marriage.transmitted_name!==change.transmission ||
    marriage.transmission_reason!==change.reason))return missing('Une convention différente est déjà inscrite pour cette union.')
  const participants=change.maternal?[...roster,...siblings]:[target]
  const required=[...new Set(participants.flatMap(r=>[r.account,r.performer]).filter((id):id is string=>Boolean(id)))].sort()
  const fingerprint=createHash('sha256').update(JSON.stringify([change,target.person,target.name,target.revision,
    marriage,...siblings.map(s=>s.person),required])).digest('hex')
  const signed=(await rows<{account:string}>(db,
    'SELECT account FROM dynasty_name_consents_612 WHERE correction=$1 AND fingerprint=$2',[ref,fingerprint])).map(r=>r.account)
  return {change,block:null,applied:false,target,marriage,fingerprint,required,signed}
}

export async function dynasticCorrectionAction(db:Db,a:Actor,f:Fields) {
  const approval=f.operation==='appliquer-rectification'
  if(approval)await permit(db,a,'régie')
  requireThat(approval || f.operation==='consentir-rectification','rectification','Rectification indisponible.')
  const plan=await inspectDynasticCorrection(db,f.ref)
  if(approval && plan.applied)return
  requireThat(plan.fingerprint && plan.target && plan.marriage && plan.fingerprint===f.relecture && f.confirmer==='oui',
    'rectification','La rectification est indisponible ou a changé depuis sa relecture.')
  const {change,target,marriage,fingerprint}=plan
  if(!approval){
    requireThat(plan.required.includes(a.id),'rectification','Ce consentement ne relève pas de votre compte.')
    await db.query('INSERT INTO dynasty_name_consents_612(correction,fingerprint,account) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      [change.ref,fingerprint,a.id])
    return
  }
  requireThat(plan.required.every(id=>plan.signed.includes(id)),'consentement','Recueillez les accords concernant cette version.')
  await db.query(`UPDATE people SET sheet=sheet||jsonb_build_object('nom',$2::text,'aliasPublics',(
    SELECT jsonb_agg(DISTINCT value ORDER BY value)
    FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(sheet->'aliasPublics')='array'
      THEN sheet->'aliasPublics' ELSE '[]'::jsonb END || to_jsonb($3::text)) a(value)
    WHERE value<>$2)),revision=revision+1 WHERE id=$1`,[target.person,change.name,change.previous])
  await db.query(`INSERT INTO sheet_versions(person,revision,sheet,state)
    SELECT id,revision,sheet,state FROM people WHERE id=$1`,[target.person])
  if(change.transmission && !marriage.transmitted_name){
    await db.query(`INSERT INTO family_history(link,version,actor,decision,details)
      SELECT link,version,$2,'avant convention 612',to_jsonb(c) FROM family_cases c WHERE link=$1`,[marriage.id,a.id])
    await db.query(`INSERT INTO family_cases(link,house_a,house_b,union_year,transmitted_name,transmission_reason)
      SELECT f.id,a.house,b.house,$2,$3,$4 FROM family f JOIN people a ON a.id=f.a JOIN people b ON b.id=f.b WHERE f.id=$1
      ON CONFLICT(link) DO UPDATE SET version=family_cases.version+1,union_year=EXCLUDED.union_year,
        transmitted_name=EXCLUDED.transmitted_name,transmission_reason=EXCLUDED.transmission_reason`,
      [marriage.id,change.year,change.transmission,change.reason])
    await db.query(`INSERT INTO family_history(link,version,actor,decision,details)
      SELECT link,version,$2,'convention 612',to_jsonb(c) FROM family_cases c WHERE link=$1`,[marriage.id,a.id])
  }
  await db.query(`INSERT INTO dynasty_name_corrections_612(correction,fingerprint,person,marriage,decided_by,previous_name,new_name)
    VALUES($1,$2,$3,$4,$5,$6,$7)`,[change.ref,fingerprint,target.person,marriage.id,a.id,target.name,change.name])
  await audit(db,a.id,'dynasties.rectification-612',target.person,change.ref)
}
