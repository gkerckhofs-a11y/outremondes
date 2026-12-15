import { after,before,test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { pool,one,transaction,type Actor } from '../lib/db'
import { migrate } from '../lib/setup'
import { makeFixtureActor } from './campagne-terrestre'
import { closeTestPool,startCluster } from './cluster'
import { assignCanonicalPlayer,chooseCanonicalProfession,canonicalAssignmentDesk,canonicalRoles } from '../lib/dynasty-assignment'
import { publicPeople } from '../lib/community'
import { renderToStaticMarkup } from 'react-dom/server'
import { CastingReservations } from '../ui/casting-reservations'
import { catalogue } from '../lib/catalogue'
import { missiveContacts } from '../lib/politics'
import { auraBalance } from '../lib/aura'
import { saveSheet } from '../lib/characters'

let cluster:Awaited<ReturnType<typeof startCluster>>,staff:Actor
before(async()=>{
  cluster=await startCluster()
  Object.assign(process.env,{DATABASE_URL:cluster.url,CAMPAIGN_KIND:'test',OUTRECIEL_V51_LEGAL:'0'})
  await migrate()
  staff={...await makeFixtureActor('varkhan','Régie fictive'),elevated:true}
  await transaction(async db=>{
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
    await db.query("UPDATE launch_v54 SET mode='fondateurs' WHERE singleton")
    await db.query("UPDATE houses SET listed=true WHERE id IN ('aelys','ordan')")
    await db.query("INSERT INTO dynasty_batches(version,digest,family_proposals,court_proposals,approved_at,approved_by) VALUES('essai-canon','recette','[]','[]',now(),$1)",[staff.id])
    await db.query("INSERT INTO aura_settings(singleton,enabled) VALUES(true,true) ON CONFLICT(singleton) DO UPDATE SET enabled=true")
  })
})
after(async()=>{if(cluster){await closeTestPool(pool());await cluster.stop()}})
async function account(name:string) {
  const id=randomUUID()
  await pool().query("INSERT INTO accounts(id,email,alias,hash,terms,verified,kind) VALUES($1,$2,$3,'-','recette',true,'test')",[id,id+'@example.test',name])
  return {id,elevated:false}
}
async function role(name:string,house='aelys',alive=true) {
  const id=randomUUID(),ref='ESSAI-'+id
  await transaction(async db=>{
    const sheet={nom:name,vie:alive?'vivant':'décédé',naissance:'559'}
    await db.query("INSERT INTO people(id,house,historical,state,published,sheet) VALUES($1,$2,$3,$4,true,$5)",[id,house,!alive,alive?'distribution':'historique',sheet])
    await db.query("INSERT INTO dynasty_roles(candidate,ref,version,house,draft,person,status) VALUES($1,$2,'essai-canon',$3,$4,$1,$5)",[id,ref,house,sheet,alive?'réservé':'archive'])
  })
  return id
}
test('Attribution explicite à un inscrit sans candidature, titre vacant seulement, Aura unique et métier choisi par le joueur',async()=>{
  const actor=await account('Interprète'),other=await account('Autre')
  const canonical=await role('Prince de recette'),sibling=await role('Princesse de recette')
  const dead=await role('Figure décédée','ordan',false)
  const form={role:canonical,compte:actor.id,motif:'Attribution de recette',confirmer:'oui',duc:'oui'}
  const run=(a:Actor,f:Record<string,string>)=>transaction(db=>assignCanonicalPlayer(db,a,f))
  await assert.rejects(run(other,form))
  await assert.rejects(run(staff,{...form,confirmer:''}))
  await assert.rejects(run(staff,{...form,role:dead,duc:''}))
  await run(staff,form);await run(staff,form)
  assert.deepEqual(await one(pool(),'SELECT account,state,profession FROM people WHERE id=$1',[canonical]),{account:actor.id,state:'actif',profession:null})
  assert.equal((await one(pool(),'SELECT state FROM seats WHERE account=$1',[actor.id]))?.state,'actif')
  assert.equal((await one(pool(),"SELECT person FROM titles WHERE house='aelys'"))?.person,canonical)
  assert.equal((await one(pool(),"SELECT holder FROM political_seats WHERE seat='aelys'"))?.holder,actor.id)
  assert.equal((await auraBalance(pool(),actor,canonical))?.available,5)
  assert.equal((await one(pool(),"SELECT count(*)::int n FROM grants WHERE beneficiary=$1",[canonical]))?.n,1)
  assert.ok((await missiveContacts(pool(),staff)).some(c=>c.account===actor.id&&c.name==='Prince de recette'))
  await assert.rejects(run(staff,{...form,role:sibling}))
  await assert.rejects(run(staff,{...form,role:sibling,compte:other.id}))
  await run(staff,{...form,role:sibling,compte:other.id,duc:''})
  assert.equal((await one(pool(),"SELECT person FROM titles WHERE house='aelys'"))?.person,canonical)
  const current=await one(pool(),'SELECT revision FROM people WHERE id=$1',[canonical])
  await assert.rejects(transaction(db=>saveSheet(db,actor,{revision:String(current!.revision),nom:'Nom différent'})),{code:'canon'})
  const job=catalogue.jobs[0]
  const métier={revision:String(current!.revision),métier:job.id,complément:job.options[0],confirmer:'oui'}
  await transaction(db=>chooseCanonicalProfession(db,actor,métier))
  await assert.rejects(transaction(db=>chooseCanonicalProfession(db,actor,métier)))
  assert.equal((await one(pool(),'SELECT profession FROM people WHERE id=$1',[canonical]))?.profession,job.id)
  assert.equal((await auraBalance(pool(),actor,canonical))?.available,5)
  assert.ok(!(await canonicalAssignmentDesk(pool())).roles.some(r=>r.person===dead))
})

test('Le lien proposé dans le casting respecte la visibilité réelle de la fiche publique',async()=>{
  const person=await role('Fiche à partager','ordan')
  const actor=await account('Interprète de la fiche à partager')
  await pool().query('UPDATE people SET account=$2 WHERE id=$1',[person,actor.id])
  for(const [state,published] of [['distribution',true],['distribution',false],['brouillon',true],['soumis',true],['actif',true]] as const) {
    await pool().query('UPDATE people SET state=$2,published=$3 WHERE id=$1',[person,state,published])
    const candidate=(await canonicalRoles(pool())).find(r=>r.person===person)
    assert.ok(candidate)
    const accessible=Boolean(await one(pool(),publicPeople+' AND p.id=$1',[person]))
    assert.equal(candidate.public_profile,accessible,state+' / publié='+published)
    assert.equal(accessible,published&&['distribution','actif'].includes(state))
    const markup=renderToStaticMarkup(await CastingReservations({roles:[candidate],back:'/regie/casting'}))
    assert.equal(markup.includes('href="/personnages/'+person+'"'),accessible)
  }
})

test('Seule la Régie corrige le canon, sans écraser un texte personnel ni exposer le dossier privé',async()=>{
  const {castingAction,performerBrief}=await import('../lib/dynasty-casting')
  const id=await role('Test du canon'), actor=await account('Interprète témoin')
  const db=pool()
  await db.query("UPDATE people SET sheet=sheet || jsonb_build_object('présentation','Initial') WHERE id=$1",[id])
  await db.query("UPDATE dynasty_roles SET draft=draft || jsonb_build_object('presentation','Initial') WHERE candidate=$1",[id])
  await db.query("INSERT INTO dynasty_briefings VALUES($1,'Tempérament','Objectif','','{}',null)",[id])
  await transaction(c=>assignCanonicalPlayer(c,staff,{role:id,compte:actor.id,confirmer:'oui'}))
  const revision=String((await one(db,'SELECT revision FROM people WHERE id=$1',[id]))!.revision)
  const form={operation:'canon-public',role:id,personne:id,revision,confirmer:'oui',fonction:'Archiviste',biographie:'Texte corrigé'}
  const save=(a:Actor,f:Record<string,string>)=>transaction(c=>castingAction(c,a,f))
  await assert.rejects(save(actor,form),{code:'mandat_absent'})
  await save(staff,form)
  await assert.rejects(save(staff,form),{code:'revision_obsolète'})
  const read=()=>one(db,publicPeople+' AND p.id=$1',[id])
  assert.equal((await read())?.présentation,'Texte corrigé')
  await db.query("UPDATE people SET sheet=sheet || jsonb_build_object('présentation','Texte personnel') WHERE id=$1",[id])
  await save(staff,{...form,revision:String(+revision+1),biographie:'Canon définitif'})
  const secret={...form,revision:String(+revision+2),operation:'canon-prive',temperament:'Patient',objectif:'Secret de jeu',note:'Note confidentielle'}
  await assert.rejects(save(actor,secret),{code:'mandat_absent'})
  await save(staff,secret)
  const record=await read()
  assert.equal(record?.présentation,'Texte personnel')
  assert.equal(record?.dyn_bio,'Canon définitif')
  assert.equal(record?.dyn_role,'Archiviste')
  assert.doesNotMatch(JSON.stringify(record),/Secret de jeu|Note confidentielle/)
  const brief=await performerBrief(db,actor.id)
  assert.equal(brief?.objective,'Secret de jeu')
  assert.doesNotMatch(JSON.stringify(brief),/Note confidentielle/)
})
