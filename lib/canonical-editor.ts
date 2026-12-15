import { audit, field, one, permit, requireThat, version, type Actor, type Db, type Fields } from './db'

export async function canonicalRecord(db:Db,a:Actor,candidate:string,lock=false) {
  await permit(db,a,'régie')
  return one(db,`SELECT d.candidate,d.person,d.ref,p.revision,p.sheet->>'nom' name,h.name house,
    d.draft->>'presentation' biography,d.draft->>'role_public_propose' label,
    p.sheet->>'présentation' introduction,ducal.details->>'label' attestation,
    b.temperament,b.objective,b.staff_note
    FROM dynasty_roles d JOIN dynasty_batches batch ON batch.version=d.version AND batch.approved_at IS NOT NULL
    JOIN people p ON p.id=d.person JOIN houses h ON h.id=p.house
    LEFT JOIN dynasty_briefings b ON b.candidate=d.candidate
    LEFT JOIN acts ducal ON ducal.house=d.house AND ducal.kind='attestation-duchesse-612'
      AND ducal.details->>'person'=d.person::text AND ducal.details->>'ref'=d.ref
    WHERE d.candidate::text=$1 ${lock?'FOR UPDATE OF d,p':''}`,[candidate])
}

export async function editCanonical(db:Db,a:Actor,f:Fields) {
  const r=await canonicalRecord(db,a,f.role,true)
  requireThat(r && r.person===f.personne && r.revision===version(f),'revision_obsolète','Cette fiche a changé. Rechargez-la avant de reprendre la correction.')
  requireThat(f.confirmer==='oui','canon','Confirmez la modification.')
  if(f.operation==='canon-public') {
    const biography=field(f,'biographie',6000)
    const label=r.attestation?r.label:field(f,'fonction',250)
    await db.query(`UPDATE dynasty_roles SET draft=draft || jsonb_build_object('presentation',$2::text,'role_public_propose',$3::text)
      WHERE candidate=$1`,[r.candidate,biography,label])
    // Une présentation personnelle distincte appartient au joueur.
    await db.query(`UPDATE people SET revision=revision+1,sheet=CASE WHEN sheet->>'présentation'=$2
      THEN sheet || jsonb_build_object('présentation',$3::text) ELSE sheet END WHERE id=$1`,[r.person,r.biography,biography])
  } else {
    requireThat(f.operation==='canon-prive' && r.temperament!=null,'canon','Dossier de jeu indisponible.')
    await db.query('UPDATE dynasty_briefings SET temperament=$2,objective=$3,staff_note=$4 WHERE candidate=$1',
      [r.candidate,field(f,'temperament',6000),field(f,'objectif',6000),field(f,'note',6000,false)||null])
    await db.query('UPDATE people SET revision=revision+1 WHERE id=$1',[r.person])
  }
  await audit(db,a.id,'casting.'+f.operation,r.person)
}
