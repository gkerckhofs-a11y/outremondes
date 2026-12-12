import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { pool, one, transaction, type Actor, type Fields } from '../lib/db'
import { migrate } from '../lib/setup'
import { snapshot } from '../lib/backup'
import { makeFixtureActor } from './campagne-terrestre'
import { closeTestPool,startCluster } from './cluster'
import { sixSealKeys, sixSealsFormat, parseSixSeals, importSixSeals, inspectSixSeals, sixSealsAction, personalSeal, houseSeal, staffSealText, sixSealsEditions } from '../lib/six-seals'
import { palaceContext } from '../lib/palace-routes'

const nameOf=(ref:string)=>'Identité fictive '+ref
const marker=(key:string,revision='1.0')=>'SIX-SCEAUX-RECETTE-'+key+'-'+revision
function specimen(edition='1.0') {
  return {format:sixSealsFormat,edition,documents:sixSealKeys.map(key=>{
    const ref=key.startsWith('personnage:')?key.slice(11):undefined
    const name=ref?nameOf(ref):undefined
    return {key,...(name&&{expectedName:name}),body:'# '+(name??key)+' — Témoin\n\n'+marker(key,edition)+'\n\nTexte fictif sans contenu de campagne.\n'}
  })}
}
test('Le format n’autorise ni dossier supplémentaire, ni duplicata, ni changement de cercle de diffusion',()=>{
  const input=specimen()
  const parsed=parseSixSeals(JSON.stringify(input))
  assert.equal(parsed.documents.length,44)
  assert.equal(parsed.documents.filter(d=>d.audience==='maison').length,6)
  assert.equal(parsed.documents.filter(d=>d.audience==='interprète').length,32)
  assert.equal(parsed.documents.filter(d=>d.audience==='régie').length,6)
  assert.equal(parsed.digest,parseSixSeals(JSON.stringify({...input,documents:[...input.documents].reverse()})).digest)
  const dup=[...input.documents];dup[1]=dup[0]!
  assert.throws(()=>parseSixSeals(JSON.stringify({...input,documents:dup})))
  assert.throws(()=>parseSixSeals(JSON.stringify({...input,documents:input.documents.slice(1)})))
  const forged=input.documents.map(d=>({...d,audience:'maison',person:'foreign',house:'varkhan'}))
  assert.equal(parseSixSeals(JSON.stringify({...input,documents:forged})).documents.find(d=>d.ref==='VA2')?.audience,'régie')
  const broken=input.documents.map(d=>d.key==='personnage:VA1'?{...d,expectedName:null}:d)
  assert.throws(()=>parseSixSeals(JSON.stringify({...input,documents:broken})))
  assert.equal(palaceContext('/jeu/ma-maison',new URLSearchParams('onglet=archives'),'varkhan'),'archives')
})
test('Import privé, rapprochement vivant, droits de lecture, reprise et retrait des Six Sceaux',async()=>{
  const cluster=await startCluster()
  Object.assign(process.env,{CAMPAIGN_KIND:'test',DATABASE_URL:cluster.url,OUTRECIEL_V51_LEGAL:'0'})
  const db=pool()
  try {
    await migrate()
    const staff={...await makeFixtureActor('varkhan','Régie de recette'),elevated:true}
    const va1=await makeFixtureActor('varkhan',nameOf('VA1'))
    const va3=await makeFixtureActor('varkhan',nameOf('VA3'))
    const va2=await makeFixtureActor('varkhan',nameOf('VA2'))
    const ae1=await makeFixtureActor('aelys',nameOf('AE1'))
    const ae2=await makeFixtureActor('aelys',nameOf('AE2'))
    const ae4=await makeFixtureActor('aelys',nameOf('AE4'))
    const outsider=await makeFixtureActor('ordan','Tiers de recette')
    const cast:Actor={id:randomUUID(),elevated:false}
    const distribution=randomUUID(),candidate=randomUUID()
    await db.query("INSERT INTO accounts(id,email,alias,hash,terms,verified,kind) VALUES($1,$2,'Interprète témoin','-','recette',true,'test')",[cast.id,cast.id+'@example.test'])
    await db.query("INSERT INTO mandates(account,role) VALUES($1,'régie')",[staff.id])
    await db.query("INSERT INTO dynasty_batches(version,digest,family_proposals,court_proposals,approved_at,approved_by) VALUES('recette-six-sceaux','fictif','[]','[]',now(),$1)",[staff.id])
    for(const [ref,p,house] of [['VA1',va1,'varkhan'],['VA3',va3,'varkhan'],['VA2',va2,'varkhan'],['AE1',ae1,'aelys'],['AE2',ae2,'aelys'],['AE4',ae4,'aelys']] as const) {
      await db.query("INSERT INTO dynasty_roles(candidate,ref,version,house,draft,person,status) VALUES($1,$2,'recette-six-sceaux',$3,$4,$5,'réservé')",[randomUUID(),ref,house,{vie:'vivant'},p.person])
    }
    await db.query("INSERT INTO people(id,house,historical,state,sheet) VALUES($1,'ordan',false,'distribution',$2)",[distribution,{nom:nameOf('OR1'),vie:'vivant'}])
    await db.query("INSERT INTO dynasty_roles(candidate,ref,version,house,draft,person,status) VALUES($1,'OR1','recette-six-sceaux','ordan',$2,$3,'réservé')",[candidate,{vie:'vivant'},distribution])
    await db.query("INSERT INTO casting_requests(candidate,applicant,motivation,availability,play_style,state) VALUES($1,$2,'recette','recette','recette','attribué')",[candidate,cast.id])
    const raw=JSON.stringify(specimen()),edition=parseSixSeals(raw).digest
    const importAs=(a:Actor)=>transaction(c=>importSixSeals(c,a,raw))
    const decide=(a:Actor,f:Fields)=>transaction(c=>sixSealsAction(c,a,{edition,confirmer:'oui',...f}))
    await assert.rejects(importAs(va1),{code:'mandat_absent'})
    await assert.rejects(importAs({...staff,elevated:false}),{code:'mandat_absent'})
    assert.equal(await importAs(staff),edition)
    assert.equal(await importAs(staff),edition)
    assert.equal((await sixSealsEditions(db,staff)).length,1)
    assert.equal((await one(db,'SELECT count(*)::int n FROM six_seal_documents'))?.n,44)
    assert.equal(await houseSeal(db,va1),undefined)
    assert.equal(await personalSeal(db,va1,va1.person),undefined)
    assert.equal(await houseSeal(db,null),undefined)
    await assert.rejects(staffSealText(db,va1,edition,'annexe:maisons'),{code:'mandat_absent'})
    assert.match((await staffSealText(db,staff,edition,'annexe:maisons'))!.body,/SIX-SCEAUX-RECETTE/)
    const first=await inspectSixSeals(db,staff,edition)
    assert.ok(first.reviews.find(r=>r.doc.canonical_ref==='AE4')?.issue)
    assert.ok(first.reviews.find(r=>r.doc.canonical_ref==='VL1')?.issue)
    await assert.rejects(decide(va1,{operation:'diffuser',relecture:first.fingerprint}),{code:'mandat_absent'})
    await assert.rejects(decide(staff,{operation:'diffuser',relecture:first.fingerprint,dossier:'personnage:VA2'}))
    await assert.rejects(decide(staff,{operation:'diffuser',relecture:first.fingerprint,dossier:'personnage:AE4'}))
    await db.query("UPDATE people SET sheet=sheet||jsonb_build_object('nom','Nom différent') WHERE id=$1",[va3.person])
    await assert.rejects(decide(staff,{operation:'diffuser',relecture:first.fingerprint}))
    const reviewed=await inspectSixSeals(db,staff,edition)
    assert.ok(reviewed.reviews.find(r=>r.doc.canonical_ref==='VA3')?.issue)
    const result=await decide(staff,{operation:'diffuser',relecture:reviewed.fingerprint})
    assert.equal(result.released,8) // six houses + VA1 + OR1
    assert.match((await houseSeal(db,va1))!.body,/RECETTE-maison:varkhan/)
    assert.match((await houseSeal(db,outsider))!.body,/RECETTE-maison:ordan/)
    assert.match((await personalSeal(db,va1,va1.person))!.body,/RECETTE-personnage:VA1/)
    assert.equal(await personalSeal(db,va3,va1.person),undefined)
    assert.equal(await personalSeal(db,staff,va1.person),undefined)
    assert.equal(await personalSeal(db,va2,va2.person),undefined)
    assert.equal(await personalSeal(db,null,va1.person),undefined)
    assert.equal(await personalSeal(db,outsider,distribution),undefined)
    assert.match((await personalSeal(db,cast,distribution))!.body,/RECETTE-personnage:OR1/)
    await db.query("UPDATE casting_requests SET state='terminé',ended_at=now() WHERE candidate=$1",[candidate])
    assert.equal(await personalSeal(db,cast,distribution),undefined)
    // An approved family act and vacant-title recognition must precede the special dossier.
    await db.query("INSERT INTO family(a,b,kind,state,source) VALUES($1,$2,'filiation','reconnu','Recette fictive')",[ae2.person,ae4.person])
    const act=(await one(db,"INSERT INTO acts(house,kind,actor,details) VALUES('aelys','désignation-canonique-ducale-v54',$1,'{}') RETURNING id",[staff.id]))!
    await db.query("INSERT INTO titles(house,person,act) VALUES('aelys',$1,$2)",[ae4.person,act.id])
    const next=await inspectSixSeals(db,staff,edition)
    assert.equal(next.reviews.find(r=>r.doc.canonical_ref==='AE4')?.issue,null)
    await decide(staff,{operation:'diffuser',relecture:next.fingerprint,dossier:'personnage:AE4'})
    assert.match((await personalSeal(db,ae4,ae4.person))!.body,/RECETTE-personnage:AE4/)
    await db.query("UPDATE accounts SET suspended=true WHERE id=$1",[va1.id])
    assert.equal(await houseSeal(db,va1),undefined)
    assert.equal(await personalSeal(db,va1,va1.person),undefined)
    await db.query("UPDATE accounts SET suspended=false WHERE id=$1",[va1.id])
    await db.query("UPDATE people SET sheet=sheet||jsonb_build_object('vie','décédé') WHERE id=$1",[va1.person])
    assert.equal(await personalSeal(db,va1,va1.person),undefined)
    assert.equal(await houseSeal(db,va1),undefined)
    await db.query("UPDATE people SET sheet=sheet||jsonb_build_object('vie','vivant') WHERE id=$1",[va1.person])
    // Import a new edition as a draft, then release one document; old text is no longer served.
    const newer=await transaction(c=>importSixSeals(c,staff,JSON.stringify(specimen('1.1'))))
    const reviewNew=await inspectSixSeals(db,staff,newer)
    assert.match((await houseSeal(db,va1))!.body,/1\.0/)
    await transaction(c=>sixSealsAction(c,staff,{operation:'diffuser',edition:newer,confirmer:'oui',dossier:'maison:varkhan',relecture:reviewNew.fingerprint}))
    assert.match((await houseSeal(db,va1))!.body,/1\.1/)
    assert.equal((await one(db,"SELECT count(*)::int n FROM six_seal_documents WHERE doc_key='maison:varkhan' AND released"))?.n,1)
    await decide(staff,{operation:'retirer',dossier:'personnage:VA1'})
    assert.equal(await personalSeal(db,va1,va1.person),undefined)
    assert.match((await staffSealText(db,staff,edition,'personnage:VA1'))!.body,/RECETTE/)
    const copy=await snapshot(db)
    assert.equal(copy.data.six_seal_editions.length,2)
    assert.equal(copy.data.six_seal_documents.length,88)
    assert.equal((await one(db,"SELECT count(*)::int n FROM six_seal_documents WHERE audience='régie' AND released"))?.n,0)
  } finally {delete process.env.OUTRECIEL_V51_LEGAL;await closeTestPool(db);await cluster.stop()}
})
